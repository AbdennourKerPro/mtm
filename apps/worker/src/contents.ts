/** Lecture et écriture des contenus préparés à l'avance (table advice). */
export interface Content<T> {
  writtenAt: string;
  body: T;
  input: string | null;
}

export async function readContent<T>(db: D1Database, kind: string): Promise<Content<T> | null> {
  const row = await db.prepare("SELECT written_at, body, input FROM advice WHERE kind = ?1").bind(kind).first<{ written_at: string; body: string; input: string | null }>();
  return row && { writtenAt: row.written_at, body: JSON.parse(row.body) as T, input: row.input };
}

export const writeContent = (db: D1Database, kind: string, body: unknown, now: Date, input = "") =>
  db
    .prepare(
      `INSERT INTO advice (kind, written_at, body, input) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (kind) DO UPDATE SET written_at = excluded.written_at, body = excluded.body, input = excluded.input`,
    )
    .bind(kind, now.toISOString(), JSON.stringify(body), input);

/** Le jour en France, AAAA-MM-JJ. */
export const parisDay = (now: Date) => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
