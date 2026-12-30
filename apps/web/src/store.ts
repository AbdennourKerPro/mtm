import {
  type Account,
  type AdviceBundle,
  type BankSwitch,
  type Closes,
  bankSwitch,
  type Choices,
  computePortfolio,
  currentRules,
  DEFAULT_NOTIFICATIONS,
  type LedgerEvent,
  manualValues,
  type NotificationSettings,
  moveRules,
  notificationSettings,
  type Order,
  pathChoices,
  type Profile,
  type Progress,
  parseEvent,
  PUSH_LIMIT,
  RULES,
  type Rules,
  type SettingsDocument,
  type StoredEvent,
  type SyncRequest,
  type SyncResponse,
  type Trade,
  tradesOf,
  type Values,
  type WeekLog,
  weekOf,
  withValues,
} from "@mtm/core";
import { type DBSchema, openDB } from "idb";
import { useSyncExternalStore } from "react";

/** seq absent : l'événement n'est pas encore arrivé au serveur. */
export type LocalEvent = LedgerEvent & { seq?: number };
type LocalDocument = SettingsDocument & { pending: boolean };

interface Schema extends DBSchema {
  events: { key: string; value: LocalEvent };
  documents: { key: string; value: LocalDocument };
  meta: { key: string; value: string | number };
}

export type SyncStatus = "en cours" | "à jour" | "expiré" | "hors connexion" | "erreur";
export interface Snapshot {
  ready: boolean;
  events: LocalEvent[];
  /** Comptes suivis. */
  accounts: Account[];
  /** Tous les comptes, y compris ceux qui ne sont plus suivis. */
  allAccounts: Account[];
  profile: Profile | null;
  /** Ce que le serveur a préparé, gardé pour le mode hors connexion. */
  advice: AdviceBundle | null;
  /** Clôtures des titres détenus, et valeurs saisies à la main. */
  quotes: Closes;
  /** Valeurs saisies à la main, pour un placement sans cours public. */
  values: Values;
  /** Taux et plafonds en vigueur, d'après les derniers relevés. */
  rules: Rules;
  /** Parcours court terme, null tant qu'il n'est pas commencé. */
  progress: Progress | null;
  /** Ordres fictifs, du plus ancien au plus récent. Ils ne passent jamais par le journal réel. */
  trades: Trade[];
  /** Actions cochées cette semaine. */
  week: WeekLog;
  notifications: NotificationSettings;
  /** Changement de banque en cours. */
  change: BankSwitch | null;
  /** Ce qui est fixé et coché dans le parcours à long terme. */
  choices: Choices;
  pending: number;
  sync: SyncStatus;
  /** Dernière synchronisation réussie, en millisecondes. */
  syncedAt: number | null;
}

let snapshot: Snapshot = { ready: false, events: [], accounts: [], allAccounts: [], profile: null, advice: null, quotes: {}, values: {}, rules: RULES, progress: null, trades: [], week: { done: [] }, notifications: DEFAULT_NOTIFICATIONS, change: null, choices: pathChoices(null), pending: 0, sync: "en cours", syncedAt: null };
const listeners = new Set<() => void>();
const publish = (change: Partial<Snapshot>) => {
  snapshot = { ...snapshot, ...change };
  for (const l of listeners) l();
};
export const useStore = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );

const database = openDB<Schema>("mtm", 1, {
  upgrade(db) {
    db.createObjectStore("events", { keyPath: "id" });
    db.createObjectStore("documents", { keyPath: "key" });
    db.createObjectStore("meta");
  },
});

/** Prévient les autres onglets qu'ils doivent relire la copie locale. */
const channel = new BroadcastChannel("mtm");
channel.onmessage = () => void reload();

const weekKey = () => `week:${weekOf(new Date().toLocaleDateString("sv-SE"))}`;

async function reload() {
  const db = await database;
  const [events, documents, syncedAt, saved] = await Promise.all([
    db.getAll("events"),
    db.getAll("documents"),
    db.get("meta", "syncedAt"),
    db.get("meta", "advice"),
  ]);
  const advice = typeof saved === "string" ? (JSON.parse(saved) as AdviceBundle) : null;
  const values = manualValues(documents.find((d) => d.key === "valeurs")?.body);
  const allAccounts = documents
    .filter((d) => d.key.startsWith("account:"))
    .map((d) => d.body as Account)
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  publish({
    ready: true,
    events,
    accounts: allAccounts.filter((a) => !a.hidden),
    allAccounts,
    profile: (documents.find((d) => d.key === "profile")?.body as Profile | undefined) ?? null,
    advice,
    quotes: withValues(advice?.market?.held ?? {}, values),
    values,
    rules: currentRules(advice?.facts ?? []),
    ...tradesOf(documents),
    week: (documents.find((d) => d.key === weekKey())?.body as WeekLog | undefined) ?? { done: [] },
    notifications: notificationSettings(documents.find((d) => d.key === "notifications")?.body),
    change: bankSwitch(documents.find((d) => d.key === "changement")?.body),
    choices: pathChoices(documents.find((d) => d.key === "parcours")?.body),
    pending: events.filter((e) => e.seq === undefined).length + documents.filter((d) => d.pending).length,
    syncedAt: typeof syncedAt === "number" ? syncedAt : null,
  });
}
async function changed() {
  channel.postMessage(null);
  await reload();
}

export async function deviceId() {
  const tx = (await database).transaction("meta", "readwrite");
  let id = await tx.store.get("deviceId");
  if (!id) await tx.store.put((id = crypto.randomUUID()), "deviceId");
  await tx.done;
  return String(id);
}

/** Enregistre sur l'appareil, puis synchronise en arrière-plan. Renvoie le nombre de nouveautés. */
export async function addEvents(events: LedgerEvent[]) {
  const tx = (await database).transaction("events", "readwrite");
  let added = 0;
  for (const e of events) {
    if (await tx.store.getKey(e.id)) continue;
    await tx.store.put(e);
    added++;
  }
  await tx.done;
  void navigator.storage?.persist?.();
  await changed();
  void synchronize();
  return added;
}

async function saveDocument(key: string, body: unknown) {
  await (await database).put("documents", { key, updatedAt: new Date().toISOString(), body, pending: true });
  await changed();
  void synchronize();
}
export const saveAccount = (account: Account) => saveDocument(`account:${account.id}`, account);
export const saveProfile = (profile: Profile) => saveDocument("profile", profile);

export const saveProgress = (progress: Progress) => saveDocument("active", progress);
export const saveOrder = (order: Order) => saveDocument(`order:${order.id}`, order);

export const saveSwitch = (change: BankSwitch | null) => saveDocument("changement", change);
export const saveValues = (values: Values) => saveDocument("valeurs", values);
export const saveChoices = (choices: Choices) => saveDocument("parcours", choices);
export const saveNotifications = (settings: NotificationSettings) => saveDocument("notifications", settings);

/** L'action court terme de la semaine. Celle du long terme est un geste du parcours, avec sa propre case. */
export const toggleWeek = () => saveDocument(weekKey(), { done: snapshot.week.done.includes("court") ? [] : ["court"] } satisfies WeekLog);

/** Une correction change les totaux calculés par le serveur : on les relit aussitôt. */
export async function saveMoveRule(key: string, rule: string) {
  const saved = (await (await database).get("documents", "mouvements"))?.body;
  await saveDocument("mouvements", { ...moveRules(saved), [key]: rule });
  await synchronize();
  await loadAdvice(true);
}

/** Le solde constaté remplace le précédent. Un compte en devise garde le dernier cours connu. */
export async function addBalance(accountId: string, amount: string) {
  const now = new Date();
  const { currency, rate } = computePortfolio(snapshot.events).balances.get(accountId) ?? { currency: "EUR", rate: "1" };
  await addEvents([
    parseEvent({
      id: crypto.randomUUID(),
      type: "balance",
      date: now.toLocaleDateString("sv-SE"),
      recordedAt: now.toISOString(),
      deviceId: await deviceId(),
      payload: { accountId, currency, rate, amount },
    }),
  ]);
}

async function exchange(request: SyncRequest): Promise<SyncResponse | Exclude<SyncStatus, "à jour" | "en cours">> {
  let res: Response;
  try {
    res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      // Une session Access expirée répond par une redirection vers la page de connexion.
      redirect: "manual",
    });
  } catch {
    return "hors connexion";
  }
  if (res.type === "opaqueredirect" || res.status === 401) return "expiré";
  if (!res.ok) return "erreur";
  return (await res.json()) as SyncResponse;
}

async function runSync(): Promise<SyncStatus> {
  const db = await database;
  for (;;) {
    const waiting = (await db.getAll("events")).filter((e) => e.seq === undefined);
    const documents = (await db.getAll("documents")).filter((d) => d.pending);
    const answer = await exchange({
      cursor: Number((await db.get("meta", "cursor")) ?? 0),
      events: waiting.slice(0, PUSH_LIMIT),
      documents: documents.map(({ pending: _, ...d }) => d),
    });
    if (typeof answer === "string") return answer;

    const tx = db.transaction(["events", "documents", "meta"], "readwrite");
    for (const e of answer.events as StoredEvent[]) await tx.objectStore("events").put(e);
    const sent = new Map(documents.map((d) => [d.key, d.updatedAt]));
    for (const d of answer.documents) {
      const local = await tx.objectStore("documents").get(d.key);
      // Un réglage modifié pendant l'échange attend le prochain envoi.
      if (local?.pending && local.updatedAt !== sent.get(d.key)) continue;
      await tx.objectStore("documents").put({ ...d, pending: false });
    }
    await tx.objectStore("meta").put(answer.cursor, "cursor");
    await tx.objectStore("meta").put(Date.now(), "syncedAt");
    await tx.done;
    await changed();
    if (!answer.more && waiting.length <= PUSH_LIMIT) return "à jour";
  }
}

let adviceAt = 0;
/** Au plus toutes les cinq minutes. En cas d'échec, la dernière version reçue reste affichée. */
export async function loadAdvice(force = false) {
  if (!force && Date.now() - adviceAt < 5 * 60_000) return;
  const res = await fetch("/api/advice", { redirect: "manual" }).catch(() => null);
  if (!res?.ok) return;
  await (await database).put("meta", await res.text(), "advice");
  adviceAt = Date.now();
  await changed();
}

/** Un signal vu n'est plus à annoncer. Hors connexion, il redeviendra nouveau à la prochaine lecture. */
export async function markRead(keys: string[]) {
  const db = await database;
  const saved = await db.get("meta", "advice");
  if (typeof saved !== "string") return;
  const bundle = JSON.parse(saved) as AdviceBundle;
  const readAt = new Date().toISOString();
  await db.put("meta", JSON.stringify({ ...bundle, signals: bundle.signals.map((s) => (keys.includes(s.key) ? { ...s, readAt } : s)) } satisfies AdviceBundle), "advice");
  await changed();
  await fetch("/api/signals/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }), redirect: "manual" }).catch(() => null);
}

/** Demande de nouveaux conseils. Renvoie la raison d'un refus, ou null. */
export async function refreshAdvice(): Promise<string | null> {
  const res = await fetch("/api/advice/refresh", { method: "POST", redirect: "manual" }).catch(() => null);
  if (!res) return "Tu es hors connexion. Réessaie quand le réseau sera revenu.";
  if (res.ok) {
    await loadAdvice(true);
    return null;
  }
  const { error } = ((await res.json().catch(() => null)) ?? {}) as { error?: string };
  return error ?? "La demande n’est pas partie. Recharge la page, puis réessaie.";
}

let running: Promise<void> | null = null;
let again = false;
/** Une seule synchronisation à la fois, tous onglets confondus. */
export function synchronize(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      publish({ sync: "en cours" });
      const sync = await navigator.locks.request("mtm-sync", runSync).catch((error): SyncStatus => {
        console.error("Synchronisation impossible", error);
        return "erreur";
      });
      publish({ sync });
      if (sync === "à jour") await loadAdvice();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

export async function start() {
  await reload();
  void synchronize();
  window.addEventListener("online", () => void synchronize());
  window.addEventListener("offline", () => void synchronize());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void synchronize();
  });
  setInterval(() => {
    if (document.visibilityState === "visible") void synchronize();
  }, 60_000);
}
