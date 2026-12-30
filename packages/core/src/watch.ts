import { Decimal } from "decimal.js";
import { LESSONS, lessonPassed, parisClock, type Progress } from "./active.ts";
import { recentChanges, weekOf } from "./advice.ts";
import { BANK_DEVICE, type BankConnection } from "./bank.ts";
import { activeOperations, type LedgerEvent } from "./events.ts";
import { idleCash } from "./indicators.ts";
import type { Plan, Profile, StepId } from "./plan.ts";
import { type Account, computePortfolio, inEuros, isReserve, isSavings, sumTotals } from "./portfolio.ts";
import { daysBetween, type Fact, FACTS, type FactId, type Rules } from "./rules.ts";

/**
 * Ce que MTM remarque tout seul. Tout est calculé et rédigé ici, sans Claude :
 * un signal est un fait daté, avec une clé stable. Le même fait donne toujours la même clé.
 */
export type SignalKind = "etape" | "reserve" | "taux" | "dort" | "conseils" | "accord" | "muette" | "pointage" | "lecon";
/** `action` : un geste est utile. `urgent` : MTM ne peut plus travailler sans ce geste. */
export type Urgency = "info" | "action" | "urgent";
export interface Signal {
  key: string;
  kind: SignalKind;
  /** Jour du fait, AAAA-MM-JJ. */
  day: string;
  urgency: Urgency;
  /** Constaté sur les comptes, et non déclaré. */
  verified: boolean;
  /** Montants, noms et dates du gabarit. */
  data: Record<string, string | number>;
}
export interface StoredSignal extends Signal {
  createdAt: string;
  readAt: string | null;
}

/** L'état du moment, tel que le serveur le connaît. */
export interface Watched {
  today: string;
  /** Comptes suivis. */
  accounts: Account[];
  events: LedgerEvent[];
  profile: Profile | null;
  plan: Plan | null;
  rules: Rules;
  facts: Fact[];
  /** Jour de rédaction des derniers conseils. */
  advisedOn: string | null;
  banks: BankConnection[];
  progress: Progress | null;
  /** Dernier jour où le parcours court terme a avancé. */
  progressOn: string | null;
}

export const WATCH = {
  /** En euros : en dessous, déplacer l'argent ne change presque rien. */
  idle: 500,
  /** Jours avant la fin d'un accord bancaire où MTM prévient. */
  consent: [0, 3, 14],
  silentDays: 2,
  manualDays: 35,
  lessonDays: 7,
  lessonReminders: 3,
} as const;
const PALIERS = [75, 50, 25] as const;

/** Tout ce qui est vrai maintenant. `known` : les clés déjà enregistrées. */
export function watch(s: Watched, known: ReadonlySet<string> = new Set()): Signal[] {
  const out: Signal[] = [];
  const add = (kind: SignalKind, id: string, urgency: Urgency, data: Signal["data"] = {}, more: Partial<Signal> = {}) =>
    out.push({ key: `${kind}:${id}`, kind, day: s.today, urgency, verified: false, data, ...more });
  const month = s.today.slice(0, 7);
  const portfolio = computePortfolio(s.events);
  const cash = (keep: (a: Account) => boolean) => sumTotals(s.accounts.filter(keep).flatMap((a) => portfolio.accounts.get(a.id) ?? [])).cash;

  for (const step of s.plan?.steps ?? []) if (step.state === "fait") add("etape", step.id, "info", { step: step.id }, { verified: true });

  if (s.plan && s.plan.cushionTarget > 0 && s.plan.cushionMissing > 0) {
    const share = (100 * (s.plan.cushionTarget - s.plan.cushionMissing)) / s.plan.cushionTarget;
    const reached = PALIERS.find((p) => share >= p);
    // Seul le plus haut palier atteint compte. Redescendre n'en annonce pas un plus bas.
    const higher = PALIERS.some((p) => p > (reached ?? 100) && known.has(`reserve:${p}`)) || known.has("etape:reserve");
    if (reached && !higher) add("reserve", String(reached), "info", { share: reached, missing: s.plan.cushionMissing }, { verified: true });
  }

  for (const f of recentChanges(s.facts, s.today))
    add("taux", `${f.id}:${f.changedOn}`, "info", { fact: f.id, value: f.value, previous: f.previous, source: f.source, readOn: f.readOn }, { day: f.changedOn });

  if (s.profile && s.profile.expenses > 0 && !s.profile.costlyDebt) {
    const { idle, yearlyInterest } = idleCash(cash((a) => a.envelope === "Compte courant" && inEuros(a)), cash((a) => a.envelope === "Livret A"), s.profile.expenses, s.rules);
    const hasSavings = s.accounts.some((a) => isSavings(a.envelope));
    if (hasSavings && idle.gte(WATCH.idle) && yearlyInterest.gt(0))
      add("dort", month, "action", { amount: idle.toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber(), interest: yearlyInterest.toDecimalPlaces(0).toNumber() }, { verified: true });
  }

  if (s.advisedOn) add("conseils", weekOf(s.advisedOn), "info", {}, { day: s.advisedOn });

  for (const b of s.banks) {
    const end = parisClock(b.validUntil).day;
    const left = b.error === "expiré" ? 0 : Math.max(0, daysBetween(s.today, end));
    const alert = WATCH.consent.find((d) => left <= d);
    if (alert !== undefined) add("accord", `${b.bank}:${end}:${alert}`, alert === 0 ? "urgent" : "action", { bank: b.bank, until: end, left });
    // Un accord fini explique déjà le silence.
    if (alert === 0 || !b.fetchedAt) continue;
    const last = parisClock(b.fetchedAt).day;
    if (daysBetween(last, s.today) > WATCH.silentDays) add("muette", `${b.bank}:${last}`, "action", { bank: b.bank, since: last });
  }

  const balances = new Map<string, LedgerEvent>();
  for (const e of activeOperations(s.events)) if (e.type === "balance") balances.set(e.payload.accountId, e);
  for (const a of s.accounts) {
    const last = balances.get(a.id);
    if (!isReserve(a.envelope) || !last || last.deviceId === BANK_DEVICE || daysBetween(last.date, s.today) <= WATCH.manualDays) continue;
    add("pointage", `${a.id}:${month}`, "action", { id: a.id, account: a.name, since: last.date });
  }

  if (s.progress && !s.progress.simulationOn && s.progressOn) {
    const next = LESSONS.findIndex((_, i) => !lessonPassed(s.progress, i + 1));
    const reminder = Math.floor(daysBetween(s.progressOn, s.today) / WATCH.lessonDays);
    if (next >= 0 && reminder >= 1 && reminder <= WATCH.lessonReminders) add("lecon", `${s.progressOn}:${reminder}`, "info", { number: next + 1, title: LESSONS[next]! });
  }
  return out;
}

const number = (v: string | number | undefined) => Number(v).toLocaleString("fr-FR");
const euros = (v: string | number | undefined) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(v));
const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const day = (v: string | number | undefined) => date.format(new Date(String(v))).replace(/^1 /, "1er ");

const STEP_DONE: Record<StepId, { title: string; text: string }> = {
  dettes: { title: "Tes crédits chers sont remboursés", text: "Tout ce que tu mets de côté travaille maintenant pour toi." },
  lep: { title: "Ton LEP est ouvert", text: "C’est le livret garanti qui rapporte le plus. Ta réserve peut y aller en premier." },
  reserve: { title: "Ta réserve est complète", text: "Tu peux encaisser un coup dur sans toucher à tes placements. La suite du plan s’ouvre." },
  pea: { title: "Ton PEA est ouvert", text: "Le compteur des cinq ans a démarré, même avec une petite somme dessus." },
  investir: { title: "Ton premier placement à long terme est fait", text: "Le plus dur est passé. La régularité fait le reste." },
};

export interface SignalText {
  title: string;
  text: string;
  /** Où agir, avec le mot du bouton. */
  link: string;
  label: string;
}
/** Le même texte partout. Sans `amounts`, aucun montant : c'est la version de l'écran verrouillé. */
export function renderSignal({ kind, data: d }: Pick<Signal, "kind" | "data">, { amounts }: { amounts: boolean }): SignalText {
  switch (kind) {
    case "etape":
      return { ...STEP_DONE[d.step as StepId], link: "/long-terme", label: "Voir mon plan" };
    case "reserve":
      return {
        title: d.share === 75 ? "Ta réserve est remplie aux trois quarts" : d.share === 50 ? "Ta réserve est remplie à moitié" : "Ta réserve est remplie au quart",
        text: amounts ? `Il manque ${euros(d.missing)} pour la compléter.` : "Ton argent mis de côté avance vers l’objectif de ton plan.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "taux": {
      const { name, unit } = FACTS[d.fact as FactId];
      return { title: `${name} : ${number(d.value)} ${unit}, au lieu de ${number(d.previous)} ${unit}`, text: "MTM utilise déjà cette valeur dans tes calculs.", link: "/carnet", label: "Voir le carnet" };
    }
    case "dort":
      return {
        title: amounts ? `${euros(d.amount)} dorment sur tes comptes courants` : "De l’argent dort sur tes comptes courants",
        text: amounts
          ? `C’est au-delà d’un mois de dépenses. Sur un livret, cette somme rapporterait au moins ${euros(d.interest)} par an, sans risque.`
          : "Tu as plus d’un mois de dépenses d’avance. Le surplus rapporterait sur un livret, sans risque.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "conseils":
      return { title: "Tes conseils de la semaine sont prêts", text: "Une action par chemin, et ce qui a changé autour de ton argent.", link: "/", label: "Lire mes conseils" };
    case "accord":
      return Number(d.left) === 0
        ? { title: `Ton accord avec ${d.bank} a pris fin`, text: "MTM ne peut plus lire ces comptes. Redonne ton accord pour reprendre le suivi.", link: "/comptes", label: "Renouveler l’accord" }
        : { title: `Ton accord avec ${d.bank} se termine le ${day(d.until)}`, text: "Renouvelle-le avant cette date pour que MTM continue à lire ces comptes.", link: "/comptes", label: "Renouveler l’accord" };
    case "muette":
      return { title: `${d.bank} ne répond plus à MTM`, text: `Le dernier solde lu date du ${day(d.since)}. MTM continue d’essayer. Si cela dure, renouvelle l’accord.`, link: "/comptes", label: "Voir mes banques" };
    case "pointage":
      return { title: `Mets à jour le solde de ${d.account}`, text: `Ce compte ne se met pas à jour tout seul. Son dernier solde date du ${day(d.since)}.`, link: "/comptes", label: "Mettre à jour" };
    case "lecon":
      return { title: `La leçon ${d.number} t’attend`, text: `${d.title}. Quelques minutes, puis un petit quiz.`, link: `/court-terme/lecon/${d.number}`, label: "Lire la leçon" };
  }
}

/** Ce que la personne peut couper séparément. */
export const SIGNAL_GROUPS = {
  gestes: { name: "Gestes utiles", hint: "Argent qui dort, solde à mettre à jour", kinds: ["dort", "pointage"] },
  banques: { name: "Connexions bancaires", hint: "Accord qui se termine, banque qui ne répond plus", kinds: ["accord", "muette"] },
  plan: { name: "Étapes franchies", hint: "Réserve qui avance, étape terminée", kinds: ["etape", "reserve"] },
  taux: { name: "Taux et plafonds", hint: "Quand une valeur utilisée par ton plan change", kinds: ["taux"] },
  conseils: { name: "Conseils de la semaine", hint: "Quand Claude les a rédigés", kinds: ["conseils"] },
  lecons: { name: "Leçons", hint: "Un rappel par semaine, trois au plus", kinds: ["lecon"] },
} as const satisfies Record<string, { name: string; hint: string; kinds: readonly SignalKind[] }>;
export type SignalGroup = keyof typeof SIGNAL_GROUPS;

/** Réglage synchronisé, sous la clé « notifications ». */
export interface NotificationSettings {
  muted: SignalGroup[];
  /** Heures calmes, heure de Paris, HH:MM. */
  from: string;
  to: string;
  /** Montrer les montants sur l'écran verrouillé. */
  amounts: boolean;
}
export const DEFAULT_NOTIFICATIONS: NotificationSettings = { muted: [], from: "21:00", to: "08:00", amounts: false };

const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
/** Un réglage illisible revient à sa valeur par défaut. */
export function notificationSettings(body: unknown): NotificationSettings {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  return {
    muted: Array.isArray(b.muted) ? b.muted.filter((g): g is SignalGroup => typeof g === "string" && Object.hasOwn(SIGNAL_GROUPS, g)) : [],
    from: isTime(b.from) ? b.from : DEFAULT_NOTIFICATIONS.from,
    to: isTime(b.to) ? b.to : DEFAULT_NOTIFICATIONS.to,
    amounts: b.amounts === true,
  };
}
export const isQuiet = ({ from, to }: NotificationSettings, time: string) => (from <= to ? time >= from && time < to : time >= from || time < to);

/** Des taux qui n'entrent dans aucun calcul du plan : ils restent dans le carnet, sans déranger. */
const BACKGROUND_FACTS: readonly string[] = ["inflation", "bceDepot"] satisfies FactId[];
const RANK: Record<Urgency, number> = { urgent: 0, action: 1, info: 2 };
/**
 * La notification à envoyer maintenant, s'il en faut une : la plus importante, et le nombre de celles qu'elle résume.
 * Une par jour au plus. Seule une urgence passe outre, jamais pendant les heures calmes.
 */
export function choosePush(waiting: StoredSignal[], settings: NotificationSettings, now: Date, lastDay: string | null): { signal: StoredSignal; others: number } | null {
  const { day: today, time } = parisClock(now);
  if (isQuiet(settings, time)) return null;
  const muted = new Set<SignalKind>(settings.muted.flatMap((g) => SIGNAL_GROUPS[g].kinds));
  const kept = waiting
    .filter((s) => !s.readAt && !muted.has(s.kind) && !BACKGROUND_FACTS.includes(String(s.data.fact)) && now.getTime() - Date.parse(s.createdAt) < 3 * 86_400_000)
    .sort((a, b) => RANK[a.urgency] - RANK[b.urgency] || b.createdAt.localeCompare(a.createdAt));
  const [signal] = kept;
  if (!signal || (lastDay === today && signal.urgency !== "urgent")) return null;
  return { signal, others: kept.length - 1 };
}

/** Le geste qui prend la place de « Cette semaine » : le plus pressant, pas encore vu, de moins de trois jours. */
export const pressing = (signals: StoredSignal[], today: string) =>
  signals
    .filter((s) => s.urgency !== "info" && !s.readAt && (s.urgency === "urgent" || daysBetween(s.day, today) < 3))
    .sort((a, b) => RANK[a.urgency] - RANK[b.urgency] || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
