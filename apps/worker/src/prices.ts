import { type Account, ACTIVE, activeOperations, type Bar, type Closes, computePortfolio, daysBetween, type Fill, type Highs, isIsin, isOpen, isWaiting, KEY_REFUSED, paperCash, parisClock, pathChoices, REFERENCE, SECURITIES, settle, trackedAssets, tradesOf } from "@mtm/core";
import { readContent, writeContent } from "./contents.ts";
import { type EventRow, toEvent } from "./sync.ts";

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

/** `asset` ne sert qu'aux messages. */
async function ask(request: typeof fetch, key: string, path: string, params: Record<string, string>, asset: string): Promise<unknown[]> {
  // La clé voyage dans l'adresse, c'est le seul moyen offert par EODHD : cette adresse ne doit jamais aller dans un journal.
  const query = new URLSearchParams({ api_token: key, fmt: "json", ...params });
  const res = await request(`https://eodhd.com/api/${path}?${query}`, { signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new PriceError("EODHD ne répond pas", false);
  });
  if (res.status === 401) throw new PriceError(KEY_REFUSED, true);
  if (res.status === 402 || res.status === 429) throw new PriceError("Limite de lectures d’EODHD atteinte pour aujourd’hui", true);
  if (res.status === 403) throw new PriceError(`L’offre EODHD ne couvre pas ${asset}`, false);
  if (!res.ok) throw new PriceError(`EODHD a répondu ${res.status} pour ${asset}`, false);
  const rows = (await res.json().catch(() => null)) as unknown;
  if (!Array.isArray(rows)) throw new PriceError(`Réponse illisible d’EODHD pour ${asset}`, false);
  return rows;
}

/** Un code sans place est coté à Paris. */
async function download(request: typeof fetch, key: string, asset: string, from: string): Promise<Bar[]> {
  const rows = await ask(request, key, `eod/${asset.includes(".") ? asset : `${asset}.PA`}`, { period: "d", order: "a", from }, asset);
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
      // Le nom d'un titre détenu ne va pas dans les journaux.
      console.error("Cours", error.message.replace(asset, "un titre"));
      log.error = error.message;
      if (error.stop) break;
    }
  }
  await saveLog(db, log, now);
  return log;
}

async function readTrades(db: D1Database) {
  const [found] = await db.batch<{ key: string; body: string }>([db.prepare("SELECT key, body FROM documents WHERE key = 'active' OR key LIKE 'order:%' OR key LIKE 'fill:%'")]);
  return tradesOf(found!.results.map((r) => ({ key: r.key, body: JSON.parse(r.body) as unknown })));
}

/** Où lire le cours d'un titre réel, par titre du journal. */
interface Listing {
  /** Null : aucune cotation en euros trouvée. */
  code: string | null;
  /** Premier achat : les cours plus anciens ne servent à rien. */
  since: string;
  askedOn: string;
}
type Listings = Record<string, Listing>;
/** Une cotation absente aujourd'hui peut apparaître plus tard. */
const ASK_AGAIN = 30;
const readListings = async (db: D1Database) => (await readContent<Listings>(db, "titres"))?.body ?? {};

/** Les titres détenus sur les comptes suivis, avec le jour de leur premier achat, et le fonds choisi dans le parcours. */
async function readHeld(db: D1Database, today: string): Promise<Map<string, string>> {
  const [events, accounts, path] = await db.batch([
    db.prepare("SELECT * FROM events WHERE type IN ('buy', 'sell', 'split', 'void')"),
    db.prepare("SELECT body FROM documents WHERE key LIKE 'account:%'"),
    db.prepare("SELECT body FROM documents WHERE key = 'parcours'"),
  ]);
  const followed = new Set((accounts!.results as { body: string }[]).map((r) => JSON.parse(r.body) as Account).filter((a) => !a.hidden).map((a) => a.id));
  const trades = activeOperations((events!.results as unknown as EventRow[]).map(toEvent)).filter((e) => followed.has(e.payload.accountId));
  const held = new Set(computePortfolio(trades).positions.map((p) => p.asset.id));
  const since = new Map<string, string>();
  for (const e of trades) if (e.payload.asset && held.has(e.payload.asset.id) && !since.has(e.payload.asset.id)) since.set(e.payload.asset.id, e.date);
  // Le fonds choisi, pas encore acheté : son cours sert à préparer le premier achat.
  const [row] = path!.results as { body: string }[];
  const { fund } = pathChoices(row && JSON.parse(row.body));
  if (isIsin(fund) && !since.has(fund)) since.set(fund, before(today, 30));
  return since;
}

/** Cherche une cotation en euros par code ISIN, à Paris de préférence. Seul le code du titre part chez le fournisseur. */
async function findListing(request: typeof fetch, key: string, isin: string): Promise<string | null> {
  const rows = (await ask(request, key, `search/${isin}`, { limit: "50" }, isin)) as { Code?: unknown; Exchange?: unknown; ISIN?: unknown; Currency?: unknown; isPrimary?: unknown }[];
  const usable = rows.filter((r) => r.ISIN === isin && r.Currency === "EUR" && /^[\w-]{1,20}$/.test(String(r.Code)) && /^[A-Z]{1,10}$/.test(String(r.Exchange)));
  const best = usable.find((r) => r.Exchange === "PA") ?? usable.find((r) => r.isPrimary === true) ?? usable[0];
  return best ? (best.Exchange === "PA" ? String(best.Code) : `${best.Code}.${best.Exchange}`) : null;
}

/** Associe chaque titre détenu à son code chez le fournisseur. Une recherche compte pour une lecture. */
async function updateListings(db: D1Database, key: string, request: typeof fetch, now: Date): Promise<string[]> {
  const today = parisClock(now).day;
  const [held, listings] = await Promise.all([readHeld(db, today), readListings(db)]);
  if (held.size === 0) return [];
  const initial = JSON.stringify(listings);
  const { slot } = lastSession(now);
  const log = await readLog(db, now);
  let asked = false;
  for (const [id, since] of held) {
    const known = listings[id];
    if (known) known.since = since;
    if (known && (known.code || daysBetween(known.askedOn, today) < ASK_AGAIN)) continue;
    const listed = SECURITIES.find((s) => s.isin === id || s.id === id);
    if (listed || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(id)) {
      listings[id] = { code: listed?.id ?? null, since, askedOn: today };
      continue;
    }
    if (log.calls >= DAILY_CALLS || log.tried[id] === slot) continue;
    asked = true;
    log.calls++;
    log.tried[id] = slot;
    try {
      listings[id] = { code: await findListing(request, key, id), since, askedOn: today };
    } catch (error) {
      if (!(error instanceof PriceError)) throw error;
      console.error("Titres", error.message.replace(id, "un titre"));
      log.error = error.message;
      if (error.stop) break;
    }
  }
  if (asked) await saveLog(db, log, now);
  if (JSON.stringify(listings) !== initial) await writeContent(db, "titres", listings, now).run();
  return [...held.keys()].flatMap((id) => listings[id]?.code ?? []);
}

/** Chaque jour de Bourse : lit les cours des titres détenus, puis de la simulation, et exécute les ordres fictifs. */
export async function runMarket(db: D1Database, key: string, request: typeof fetch, now: Date) {
  const { progress, trades } = await readTrades(db);
  const held = await updateListings(db, key, request, now);
  const simulated = progress?.simulationOn ? trackedAssets(trades, REFERENCE).slice(0, ACTIVE.tracked) : [];
  await update(db, key, request, now, [...new Set([...held, ...simulated])], DAILY_CALLS);
  if (!progress?.simulationOn) return;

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

/** Clôtures de chaque titre réel depuis son premier achat, par titre du journal. */
async function readHeldCloses(db: D1Database, now: Date) {
  const all = Object.entries(await readListings(db));
  const found = all.flatMap(([id, l]) => (l.code ? [{ id, code: l.code, from: before(l.since, 10) }] : []));
  const held: Closes = {};
  const highs: Highs = {};
  if (found.length > 0) {
    const year = before(parisClock(now).day, 365);
    const closes = await readCloses(db, found.map((f) => f.code), [year, ...found.map((f) => f.from)].sort()[0]!);
    for (const f of found) {
      const list = closes[f.code]?.filter(([day]) => day >= f.from);
      if (list?.length) held[f.id] = list;
      const high = closes[f.code]?.filter(([day]) => day >= year).toSorted((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
      if (high) highs[f.id] = high;
    }
  }
  return { held, highs, unpriced: all.flatMap(([id, l]) => (l.code ? [] : [id])) };
}

/** Clôtures des titres détenus, et depuis le début de la simulation pour tous ceux passés par le portefeuille fictif. */
export async function readMarket(db: D1Database, now: Date) {
  const [{ progress, trades }, content, real] = await Promise.all([readTrades(db), readContent<Log>(db, "cours"), readHeldCloses(db, now)]);
  const error = content?.body.error ?? null;
  if (!progress?.simulationOn) return { closes: {}, error, ...real };
  const assets = [...new Set([REFERENCE, ...trades.map((t) => t.order.asset)])];
  return { closes: await readCloses(db, assets, before(progress.simulationOn, 10)), error, ...real };
}

/** L'historique d'un titre qu'on regarde avant de passer un ordre. Garde assez de lectures pour les titres déjà suivis. */
export async function lookUp(db: D1Database, key: string, request: typeof fetch, asset: string, now: Date) {
  const [{ trades }, listings] = await Promise.all([readTrades(db), readListings(db)]);
  const tracked = [...new Set([...trackedAssets(trades, REFERENCE), ...Object.values(listings).flatMap((l) => l.code ?? [])])];
  const reserved = parisClock(now).time < READY && !tracked.includes(asset) ? tracked.length : 0;
  const log = await update(db, key, request, now, [asset], Math.max(0, DAILY_CALLS - reserved));
  const bars = (await readCloses(db, [asset], before(now.toISOString().slice(0, 10), 370)))[asset] ?? [];
  const last = bars.at(-1)?.[0];
  if (!last || daysBetween(last, lastSession(now).session) > 7) throw new PriceError(log.error ?? `Aucun cours récent pour ${asset}`, false);
  return bars;
}
