import {
  InvalidEvent,
  type LedgerEvent,
  parseEvent,
  PULL_LIMIT,
  PUSH_LIMIT,
  type SettingsDocument,
  type StoredEvent,
  type SyncRequest,
  type SyncResponse,
} from "@mtm/core";

const MAX_BODY = 20_000;

export function parseSyncRequest(input: unknown): SyncRequest {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const { cursor, events, documents } = r;
  if (!Number.isSafeInteger(cursor) || (cursor as number) < 0) throw new InvalidEvent("Curseur invalide");
  if (!Array.isArray(events) || events.length > PUSH_LIMIT) throw new InvalidEvent("Trop d'événements");
  if (!Array.isArray(documents) || documents.length > PUSH_LIMIT) throw new InvalidEvent("Trop de réglages");
  return { cursor: cursor as number, events: events.map(parseEvent), documents: documents.map(parseDocument) };
}

function parseDocument(input: unknown): SettingsDocument {
  const d = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (typeof d.key !== "string" || !/^[a-z]+(:[\w-]{1,64})?$/.test(d.key)) throw new InvalidEvent("Réglage invalide");
  if (typeof d.updatedAt !== "string" || Number.isNaN(Date.parse(d.updatedAt))) throw new InvalidEvent("Date de réglage invalide");
  if (d.body === undefined || JSON.stringify(d.body).length > MAX_BODY) throw new InvalidEvent("Réglage vide ou trop long");
  return { key: d.key, updatedAt: new Date(d.updatedAt).toISOString(), body: d.body };
}

interface EventRow {
  seq: number;
  id: string;
  type: string;
  occurred_on: string;
  recorded_at: string;
  device_id: string;
  payload: string;
}

/** Un événement déjà connu est ignoré : renvoyer un lot est sans effet. */
export const insertEvents = (db: D1Database, events: LedgerEvent[]) =>
  db
    .prepare(
      `INSERT INTO events (id, type, occurred_on, recorded_at, device_id, payload)
       SELECT value ->> 'id', value ->> 'type', value ->> 'date', value ->> 'recordedAt', value ->> 'deviceId', value -> 'payload'
       FROM json_each(?1) WHERE true ORDER BY key
       ON CONFLICT (id) DO NOTHING`,
    )
    .bind(JSON.stringify(events));

/** Une requête SQL par nature d'écriture, quel que soit le nombre de lignes : l'offre gratuite les compte. */
export async function sync(db: D1Database, request: SyncRequest, now: Date): Promise<SyncResponse> {
  const writes: D1PreparedStatement[] = [];
  if (request.events.length > 0) writes.push(insertEvents(db, request.events));
  if (request.documents.length > 0) {
    // Une horloge en avance ne doit pas bloquer les écritures suivantes : on ramène au présent.
    const limit = now.toISOString();
    const documents = request.documents.map((d) => (d.updatedAt > limit ? { ...d, updatedAt: limit } : d));
    writes.push(
      db
        .prepare(
          `INSERT INTO documents (key, version, updated_at, body)
           SELECT value ->> 'key', 1, value ->> 'updatedAt', value -> 'body' FROM json_each(?1) WHERE true
           ON CONFLICT (key) DO UPDATE SET version = version + 1, updated_at = excluded.updated_at, body = excluded.body
           WHERE excluded.updated_at > documents.updated_at`,
        )
        .bind(JSON.stringify(documents)),
    );
  }
  const results = await db.batch([
    ...writes,
    db.prepare("SELECT * FROM events WHERE seq > ?1 ORDER BY seq LIMIT ?2").bind(request.cursor, PULL_LIMIT + 1),
    db.prepare("SELECT key, updated_at, body FROM documents"),
  ]);
  const rows = results.at(-2)!.results as unknown as EventRow[];
  const documents = results.at(-1)!.results as unknown as { key: string; updated_at: string; body: string }[];
  const page = rows.slice(0, PULL_LIMIT);
  return {
    cursor: page.at(-1)?.seq ?? request.cursor,
    more: rows.length > PULL_LIMIT,
    events: page.map(
      (r) =>
        ({
          seq: r.seq,
          id: r.id,
          type: r.type,
          date: r.occurred_on,
          recordedAt: r.recorded_at,
          deviceId: r.device_id,
          payload: JSON.parse(r.payload),
        }) as LedgerEvent & StoredEvent,
    ),
    documents: documents.map((d) => ({ key: d.key, updatedAt: d.updated_at, body: JSON.parse(d.body) })),
  };
}
