import { ACTIVE, type Bar, type Closes, daysBetween, type Fill, isOpen, isWaiting, type Order, paperCash, parisClock, type Progress, REFERENCE, securityOf, settle, trackedAssets, type Trade } from "@mtm/core";
import { readContent, writeContent } from "./contents.ts";

/** Offre gratuite d'EODHD : 20 lectures par jour, remises à zéro à minuit GMT. */
const DAILY_CALLS = 20;
/** Les clôtures de Paris arrivent deux à trois heures après 17 h 35. */
const READY = "20:45";

interface Log {
  day: string;
  calls: number;
  /** Dernier créneau essayé par titre : un jour férié ne doit pas épuiser les lectures. */
  tried: Record<string, string>;
  error: string | null;
}
const readLog = async (db: D1Database, now: Date): Promise<Log> => {
  const day = now.toISOString().slice(0, 10);
  const log = (await readContent<Log>(db, "cours"))?.body;
  return log ? (log.day === day ? log : { ...log, day, calls: 0 }) : { day, calls: 0, tried: {}, error: null };
};
const saveLog = (db: D1Database, log: Log, now: Date) => writeContent(db, "cours", log, now).run();

const before = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
/** La dernière séance dont la clôture devrait être publiée, et le créneau d'essai : le soir, puis le matin suivant. */
export function lastSession(now: Date) {
  const { day, time } = parisClock(now);
  let session = time >= READY ? day : before(day, 1);
  while ([0, 6].includes(new Date(session).getUTCDay())) session = before(session, 1);
  return { session, slot: `${session} ${time >= "07:00" && time < READY ? "matin" : "soir"}` };
}

export class PriceError extends Error {
  /** Inutile d'essayer les titres suivants. */
  constructor(
    message: string,
    readonly stop: boolean,
  ) {
    super(message);
  }
}

async function download(request: typeof fetch, key: string, asset: string, from: string): Promise<Bar[]> {
  // La clé voyage dans l'adresse, c'est le seul moyen offert par EODHD : cette adresse ne doit jamais aller dans un journal.
  const query = new URLSearchParams({ api_token: key, fmt: "json", period: "d", order: "a", from });
  const res = await request(`https://eodhd.com/api/eod/${asset}.PA?${query}`, { signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new PriceError("EODHD ne répond pas", false);
  });
  if (res.status === 401) throw new PriceError("EODHD refuse la clé de MTM", true);
  if (res.status === 402 || res.status === 429) throw new PriceError("Limite de lectures d’EODHD atteinte pour aujourd’hui", true);
  if (res.status === 403) throw new PriceError(`L’offre EODHD ne couvre pas ${asset}`, false);
  if (!res.ok) throw new PriceError(`EODHD a répondu ${res.status} pour ${asset}`, false);
  const rows = (await res.json().catch(() => null)) as unknown;
  if (!Array.isArray(rows)) throw new PriceError(`Réponse illisible d’EODHD pour ${asset}`, false);
  return (rows as Partial<Record<keyof Bar | "date", unknown>>[]).flatMap((r) => {
    const [open, high, low, close] = [r.open, r.high, r.low, r.close].map(Number) as [number, number, number, number];
    const valid = typeof r.date === "string" && /^\d{4}-\d\d-\d\d$/.test(r.date) && [open, high, low, close].every((v) => Number.isFinite(v) && v > 0) && low <= high;
    return valid ? [{ day: r.date as string, open, high, low, close }] : [];
  });
}

const insert = (db: D1Database, asset: string, bars: Bar[]) =>
  db
    .prepare(
      `INSERT INTO prices (asset, day, open, high, low, close)
       SELECT ?1, value ->> 'day', value ->> 'open', value ->> 'high', value ->> 'low', value ->> 'close' FROM json_each(?2) WHERE true
       ON CONFLICT (asset, day) DO UPDATE SET open = excluded.open, high = excluded.high, low = excluded.low, close = excluded.close`,
    )
    .bind(asset, JSON.stringify(bars))
    .run();

const lastDays = async (db: D1Database) =>
  new Map((await db.batch<{ asset: string; day: string }>([db.prepare("SELECT asset, MAX(day) AS day FROM prices GROUP BY asset")]))[0]!.results.map((r) => [r.asset, r.day]));

/** Lit les séances manquantes de chaque titre, dans la limite du jour. */
async function update(db: D1Database, key: string, request: typeof fetch, now: Date, assets: string[], budget: number) {
  const { session, slot } = lastSession(now);
  const [known, log] = await Promise.all([lastDays(db), readLog(db, now)]);
  const due = assets.filter((a) => (known.get(a) ?? "") < session && log.tried[a] !== slot);
  if (due.length === 0) return log;
  log.error = null;
  for (const asset of due) {
    if (log.calls >= budget) {
      log.error = "Limite de lectures du jour atteinte";
      break;
    }
    log.calls++;
    log.tried[asset] = slot;
    try {
      const from = known.has(asset) ? before(known.get(asset)!, -1) : before(session, 365);
      const bars = await download(request, key, asset, from);
      if (bars.length > 0) await insert(db, asset, bars);
    } catch (error) {
      if (!(error instanceof PriceError)) throw error;
      console.error("Cours", error.message);
      log.error = error.message;
      if (error.stop) break;
    }
  }
  await saveLog(db, log, now);
  return log;
}

export async function readTrades(db: D1Database): Promise<{ progress: Progress | null; trades: Trade[] }> {
  const [found] = await db.batch<{ key: string; body: string }>([db.prepare("SELECT key, body FROM documents WHERE key = 'active' OR key LIKE 'order:%' OR key LIKE 'fill:%'")]);
  const documents = new Map(found!.results.map((r) => [r.key, JSON.parse(r.body) as unknown]));
  const orders = [...documents].filter(([key]) => key.startsWith("order:")).map(([, body]) => body as Order);
  return {
    progress: (documents.get("active") as Progress | undefined) ?? null,
    trades: orders
      .filter((o) => securityOf(o.asset) && o.exits?.length > 0)
      .sort((a, b) => a.placedAt.localeCompare(b.placedAt))
      .map((order) => ({ order, fill: (documents.get(`fill:${order.id}`) as Fill | undefined) ?? null })),
  };
}

/** Chaque jour de Bourse : lit les cours utiles à la simulation, puis exécute les ordres fictifs. */
export async function runSimulation(db: D1Database, key: string, request: typeof fetch, now: Date) {
  const { progress, trades } = await readTrades(db);
  if (!progress?.simulationOn) return;
  await update(db, key, request, now, trackedAssets(trades, REFERENCE).slice(0, ACTIVE.tracked), DAILY_CALLS);

  const live = trades.filter((t) => isOpen(t) || isWaiting(t));
  if (live.length === 0) return;
  const today = parisClock(now).day;
  const since = live.map((t) => parisClock(t.order.placedAt).day).sort()[0]!;
  const assets = [...new Set(live.map((t) => t.order.asset))];
  const [rows] = await db.batch<Bar & { asset: string }>([
    db.prepare("SELECT * FROM prices WHERE asset IN (SELECT value FROM json_each(?1)) AND day >= ?2 ORDER BY day").bind(JSON.stringify(assets), since),
  ]);
  const changed: { key: string; body: Fill }[] = [];
  // Les ventes d'abord : elles libèrent l'argent des achats suivants.
  for (const t of [...live.filter(isOpen), ...live.filter(isWaiting)]) {
    const bars = rows!.results.filter((r) => r.asset === t.order.asset).map(({ asset: _, ...b }) => b);
    const next = settle(t.order, t.fill, bars, paperCash(trades), today);
    if (!next || JSON.stringify(next) === JSON.stringify(t.fill)) continue;
    t.fill = next;
    changed.push({ key: `fill:${t.order.id}`, body: next });
  }
  if (changed.length === 0) return;
  await db
    .prepare(
      `INSERT INTO documents (key, version, updated_at, body)
       SELECT value ->> 'key', 1, ?2, value -> 'body' FROM json_each(?1) WHERE true
       ON CONFLICT (key) DO UPDATE SET version = version + 1, updated_at = excluded.updated_at, body = excluded.body`,
    )
    .bind(JSON.stringify(changed), now.toISOString())
    .run();
}

async function readCloses(db: D1Database, assets: string[], from: string): Promise<Closes> {
  const [rows] = await db.batch<{ asset: string; day: string; close: number }>([
    db.prepare("SELECT asset, day, close FROM prices WHERE asset IN (SELECT value FROM json_each(?1)) AND day >= ?2 ORDER BY day").bind(JSON.stringify(assets), from),
  ]);
  const closes: Closes = {};
  for (const r of rows!.results) (closes[r.asset] ??= []).push([r.day, r.close]);
  return closes;
}

/** Clôtures depuis le début de la simulation, pour tous les titres passés par le portefeuille. */
export async function readMarket(db: D1Database) {
  const { progress, trades } = await readTrades(db);
  const log = (await readContent<Log>(db, "cours"))?.body ?? null;
  if (!progress?.simulationOn) return { closes: {}, error: log?.error ?? null };
  const assets = [...new Set([REFERENCE, ...trades.map((t) => t.order.asset)])];
  return { closes: await readCloses(db, assets, before(progress.simulationOn, 10)), error: log?.error ?? null };
}

/** L'historique d'un titre qu'on regarde avant de passer un ordre. Garde assez de lectures pour les titres déjà suivis. */
export async function lookUp(db: D1Database, key: string, request: typeof fetch, asset: string, now: Date) {
  const { trades } = await readTrades(db);
  const tracked = trackedAssets(trades, REFERENCE);
  const reserved = parisClock(now).time < READY && !tracked.includes(asset) ? tracked.length : 0;
  const log = await update(db, key, request, now, [asset], Math.max(0, DAILY_CALLS - reserved));
  const bars = (await readCloses(db, [asset], before(now.toISOString().slice(0, 10), 370)))[asset] ?? [];
  const last = bars.at(-1)?.[0];
  if (!last || daysBetween(last, lastSession(now).session) > 7) throw new PriceError(log.error ?? `Aucun cours récent pour ${asset}`, false);
  return bars;
}
