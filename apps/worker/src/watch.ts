import { type Advice, choosePush, currentRules, type Fact, type MonthReview, type News, notificationSettings, renderSignal, type Signal, type StoredSignal, watch, type WeekLog, weekOf } from "@mtm/core";
import { listConnections } from "./bank.ts";
import { parisDay, readContent, writeContent } from "./contents.ts";
import { push, type PushMessage, type Subscription, vapid } from "./push.ts";
import { readState, type State } from "./state.ts";
import { sync } from "./sync.ts";

interface Row {
  key: string;
  kind: Signal["kind"];
  day: string;
  urgency: Signal["urgency"];
  verified: number;
  data: string;
  created_at: string;
  read_at: string | null;
}
const toSignal = (r: Row): StoredSignal => ({
  key: r.key,
  kind: r.kind,
  day: r.day,
  urgency: r.urgency,
  verified: r.verified === 1,
  data: JSON.parse(r.data),
  createdAt: r.created_at,
  readAt: r.read_at,
});
const rows = async <T>(statement: D1PreparedStatement, db: D1Database) => (await db.batch<T>([statement]))[0]!.results;

/** Le carnet de route : deux mois de signaux, du plus récent au plus ancien. */
export const readSignals = async (db: D1Database, now: Date) =>
  (await rows<Row>(db.prepare("SELECT * FROM signals WHERE silent = 0 AND day >= ?1 ORDER BY day DESC, created_at DESC LIMIT 100").bind(parisDay(new Date(now.getTime() - 60 * 86_400_000))), db)).map(toSignal);

export const markRead = (db: D1Database, keys: string[], now: Date) =>
  db.batch([db.prepare("UPDATE signals SET read_at = ?2 WHERE read_at IS NULL AND key IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(keys), now.toISOString())]);

export const subscribe = (db: D1Database, s: Subscription, now: Date) =>
  db.batch([
    db
      .prepare("INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth")
      .bind(s.endpoint, s.p256dh, s.auth, now.toISOString()),
  ]);
export const unsubscribe = (db: D1Database, endpoint: string) => db.batch([db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1").bind(endpoint)]);

/** Jour de la dernière notification. Son absence marque le tout premier passage. */
interface Log {
  lastPush: string | null;
}
/** Vrai depuis longtemps sans doute, mais MTM ne sait pas depuis quand : le carnet ne l'invente pas. */
const UNDATED: readonly Signal["kind"][] = ["etape", "reserve", "lecon", "plafond", "ecart"];

/** Constate, enregistre, puis prévient si besoin. Un passage manqué ne perd rien, un passage répété ne répète rien. */
export async function runWatch(db: D1Database, facts: Fact[], news: News[], request: typeof fetch, now: Date) {
  const [state, banks, advice, review, log, stored] = await Promise.all([
    readState(db, now, currentRules(facts)),
    listConnections(db),
    readContent<Advice>(db, "conseils"),
    readContent<MonthReview>(db, "bilan"),
    readContent<Log>(db, "veille"),
    rows<{ key: string; urgency: string; read_at: string | null }>(db.prepare("SELECT key, urgency, read_at FROM signals"), db),
  ]);
  const active = state.documents.find((d) => d.key === "active");
  const known = new Set(stored.map((r) => r.key));
  const current = watch(
    {
      today: state.today,
      accounts: state.accounts,
      events: state.events,
      profile: state.profile,
      plan: state.plan,
      rules: state.rules,
      facts,
      news,
      advisedOn: advice && parisDay(new Date(advice.writtenAt)),
      tradesReviewed: Boolean(advice?.body.review),
      banks,
      progress: state.progress,
      progressOn: active ? parisDay(new Date(active.updatedAt)) : null,
      trades: state.trades,
      journey: state.journey,
      market: state.market,
      flows: state.flows,
      review: review && { ...review.body, writtenOn: parisDay(new Date(review.writtenAt)) },
    },
    known,
  );
  const at = now.toISOString();
  const first = log === null;
  const fresh = current.filter((s) => !known.has(s.key)).map((s) => ({ ...s, verified: s.verified ? 1 : 0, silent: first && UNDATED.includes(s.kind) ? 1 : 0 }));
  // Un geste qui n'est plus nécessaire ne reste pas à faire.
  const still = new Set(current.map((s) => s.key));
  const settled = stored.filter((r) => r.urgency !== "info" && !r.read_at && !still.has(r.key)).map((r) => r.key);
  if (fresh.length > 0)
    await db.batch([
      db
        .prepare(
          `INSERT INTO signals (key, kind, day, urgency, verified, data, silent, created_at, pushed_at)
           SELECT value ->> 'key', value ->> 'kind', value ->> 'day', value ->> 'urgency', value ->> 'verified', value -> 'data', value ->> 'silent', ?2, ?3
           FROM json_each(?1) WHERE true ON CONFLICT (key) DO NOTHING`,
        )
        .bind(JSON.stringify(fresh), at, first ? at : null),
    ]);
  if (settled.length > 0) await markRead(db, settled, now);
  if (fresh.some((s) => s.kind === "geste" || s.kind === "versement")) await tickWeek(db, state, advice?.body ?? null, now);
  // Au premier passage, tout est nouveau : MTM ne réveille personne pour ça.
  if (first) return void (await writeContent(db, "veille", { lastPush: null } satisfies Log, now).run());

  const [waiting, devices] = await Promise.all([
    rows<Row>(db.prepare("SELECT * FROM signals WHERE pushed_at IS NULL AND read_at IS NULL"), db),
    rows<Subscription>(db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions"), db),
  ]);
  if (devices.length === 0 || waiting.length === 0) return;
  const settings = notificationSettings(state.documents.find((d) => d.key === "notifications")?.body);
  const chosen = choosePush(waiting.map(toSignal), settings, now, log.body.lastPush);
  if (!chosen) return;
  const { title, text, link } = renderSignal(chosen.signal, { amounts: settings.amounts });
  const { others } = chosen;
  const message = { title, text: others === 0 ? text : `${text} Et ${others === 1 ? "une autre nouveauté" : `${others} autres nouveautés`} dans ton carnet.`, link, key: chosen.signal.key };
  if (await notify(db, devices, message, chosen.signal.urgency === "urgent", request, now))
    await db.batch([
      // Les autres sont annoncées avec elle : elles n'auront pas leur propre notification.
      db.prepare("UPDATE signals SET pushed_at = ?2 WHERE key IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(waiting.map((r) => r.key)), at),
      writeContent(db, "veille", { lastPush: state.today } satisfies Log, now),
    ]);
}

/** Le virement prévu a été vu : l'action de la semaine se coche seule, si c'est bien de verser qu'elle demandait. */
async function tickWeek(db: D1Database, state: State, advice: Advice | null, now: Date) {
  const amount = advice?.long?.amount;
  if (!amount || !["capacity", "cushionPayment", "monthlyEquity", "monthlySafe"].includes(amount)) return;
  const key = `week:${weekOf(state.today)}`;
  const done = (state.documents.find((d) => d.key === key)?.body as WeekLog | undefined)?.done ?? [];
  if (done.includes("long")) return;
  await sync(db, { cursor: 0, events: [], documents: [{ key, updatedAt: now.toISOString(), body: { done: [...done, "long"] } satisfies WeekLog }] }, now);
}

/** Vrai si au moins un appareil l'a reçue. Un abonnement terminé est oublié. */
export async function notify(db: D1Database, devices: Subscription[], message: PushMessage, urgent: boolean, request: typeof fetch, now: Date) {
  const keys = await vapid(db, now);
  const results = await Promise.all(devices.map((d) => push(keys, d, message, urgent, request, now)));
  for (const [i, r] of results.entries()) if (r === "abonnement fini") await unsubscribe(db, devices[i]!.endpoint);
  return results.includes("reçue");
}
