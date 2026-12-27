import { securityOf } from "./market.ts";
import type { Plan } from "./plan.ts";
import { daysBetween } from "./rules.ts";

/** Le parcours d'investissement actif : apprendre, s'entraîner avec de l'argent fictif, puis risquer un peu plus à chaque niveau. */
export const LEVELS = ["Bases", "Simulation", "Petites mises", "Mises limitées", "Poche complète"] as const;

export const LESSONS = [
  "Ce qu’est une action, et qui fixe son cours",
  "Les ordres : au marché, à cours limité, à seuil",
  "Frais et impôts : ce que coûte un aller-retour",
  "Taille d’un ordre et perte maximale",
  "Lire un cours sans se raconter d’histoire",
  "Diversifier : pourquoi dix titres peuvent n’en faire qu’un",
  "Les réflexes qui font perdre",
  "Tenir un journal et juger sa méthode",
] as const;

/** Tout ce qui règle le parcours, au même endroit. */
export const ACTIVE = {
  quizPass: 0.8,
  paperCash: 10_000,
  fee: 1,
  /** Part maximale du portefeuille perdue si le cours de sortie est touché. */
  maxLoss: 0.01,
  maxWeight: 0.2,
  orderDays: 30,
  weeks: 8,
  closed: 10,
  compliance: 0.9,
  drawdown: 0.15,
  /** Mois passés à chaque niveau réel avant le suivant. */
  realMonths: 3,
  /** Plafond de la poche réelle aux niveaux 3, 4 et 5, en part de ce qui est placé à long terme. */
  realShare: [0.01, 0.025, 0.05],
  setbackLoss: 0.25,
  setbackDays: 28,
  tracked: 15,
} as const;

/** Réglage synchronisé, sous la clé « active ». */
export interface Progress {
  startedOn: string;
  /** Meilleur résultat par leçon, de 0 à 1. La clé est le numéro de la leçon, à partir de 1. */
  lessons: Record<string, number>;
  simulationOn?: string;
  realOn?: string;
}

/** Une séance de Bourse, cours bruts en euros. */
export interface Bar {
  day: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type Broken = "perte" | "taille";
/** Écrit par la personne, sous la clé « order:<id> ». Le serveur n'y touche jamais. */
export interface Order {
  id: string;
  asset: string;
  quantity: number;
  kind: "marché" | "limite";
  limit: number | null;
  why: string;
  horizon: "semaines" | "mois";
  placedAt: string;
  /** Cours de sortie successifs. Le premier est fixé avant l'achat. */
  exits: { at: string; price: number }[];
  /** Règles dépassées au moment de valider. */
  broken: Broken[];
  sale: { at: string; why: string } | null;
  cancelled?: boolean;
}
/** Écrit par le serveur, sous la clé « fill:<id> » : une modification hors connexion ne peut pas effacer une exécution. */
export interface Fill {
  state: "ouvert" | "clos" | "expiré" | "refusé";
  bought: { day: string; price: number } | null;
  sold: { day: string; price: number; by: "vente" | "sortie" } | null;
}

const PARIS = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });
/** Jour et heure à Paris : « 2026-12-28 » et « 17:31 ». */
export const parisClock = (iso: string | Date) => {
  const [day, time] = PARIS.format(new Date(iso)).split(" ");
  return { day: day!, time: time! };
};
/** Un ordre au marché passé avant la clôture prend celle du jour. */
const reaches = (bar: Bar, at: string) => {
  const { day, time } = parisClock(at);
  return bar.day > day || (bar.day === day && time < "17:30");
};
const cents = (v: number) => Math.round(v * 100) / 100;

/** Le cours de sortie en vigueur au début d'une séance : un changement fait pendant la séance vaut pour la suivante. */
export const exitOn = (order: Order, day: string) => (order.exits.findLast((e) => parisClock(e.at).day < day) ?? order.exits[0]!).price;
export const loweredExit = (order: Order) => order.exits.some((e, i) => i > 0 && e.price < order.exits[i - 1]!.price);

/**
 * Fait avancer un ordre séance après séance. Sans effet s'il est déjà terminé, ou s'il n'y a rien de nouveau.
 * Le plus bas du jour où l'ordre est passé a pu avoir lieu avant lui : une limite ou un cours de sortie ne joue qu'à partir de la séance suivante.
 */
export function settle(order: Order, fill: Fill | null, bars: Bar[], cash: number, today: string): Fill | null {
  let now = fill;
  if (now && now.state !== "ouvert") return now;
  const placed = parisClock(order.placedAt).day;
  for (const bar of [...bars].sort((a, b) => a.day.localeCompare(b.day))) {
    if (!now) {
      if (order.cancelled) return null;
      if (daysBetween(placed, bar.day) > ACTIVE.orderDays) break;
      const price = order.kind === "marché" ? (reaches(bar, order.placedAt) ? bar.close : null) : bar.day > placed && bar.low <= order.limit! ? Math.min(bar.open, order.limit!) : null;
      if (price === null) continue;
      if (order.quantity * price + ACTIVE.fee > cash) return { state: "refusé", bought: null, sold: null };
      now = { state: "ouvert", bought: { day: bar.day, price }, sold: null };
      continue;
    }
    if (bar.day <= now.bought!.day) continue;
    const exit = exitOn(order, bar.day);
    if (bar.low <= exit) return { ...now, state: "clos", sold: { day: bar.day, price: Math.min(bar.open, exit), by: "sortie" } };
    if (order.sale && reaches(bar, order.sale.at)) return { ...now, state: "clos", sold: { day: bar.day, price: bar.close, by: "vente" } };
  }
  if (!now && daysBetween(placed, today) > ACTIVE.orderDays) return { state: "expiré", bought: null, sold: null };
  return now;
}

export interface Trade {
  order: Order;
  fill: Fill | null;
}
/** Le parcours et les ordres fictifs, tels que rangés dans les réglages synchronisés. */
export function tradesOf(documents: { key: string; body: unknown }[]): { progress: Progress | null; trades: Trade[] } {
  const byKey = new Map(documents.map((d) => [d.key, d.body]));
  const orders = documents.filter((d) => d.key.startsWith("order:")).map((d) => d.body as Order);
  return {
    progress: (byKey.get("active") as Progress | undefined) ?? null,
    trades: orders
      .filter((o) => securityOf(o.asset) && o.exits?.length > 0)
      .sort((a, b) => a.placedAt.localeCompare(b.placedAt))
      .map((order) => ({ order, fill: (byKey.get(`fill:${order.id}`) as Fill | undefined) ?? null })),
  };
}
export const paperCash = (trades: Trade[], until = "9999") =>
  cents(
    trades.reduce((cash, { order, fill }) => {
      if (fill?.bought && fill.bought.day <= until) cash -= order.quantity * fill.bought.price + ACTIVE.fee;
      if (fill?.sold && fill.sold.day <= until) cash += order.quantity * fill.sold.price - ACTIVE.fee;
      return cash;
    }, ACTIVE.paperCash),
  );
export const tradeResult = ({ order, fill }: Trade) => (fill?.bought && fill.sold ? cents(order.quantity * (fill.sold.price - fill.bought.price) - 2 * ACTIVE.fee) : null);
export const isOpen = (t: Trade) => t.fill?.state === "ouvert";
export const isWaiting = (t: Trade) => t.fill === null && !t.order.cancelled;

/** Titres dont il faut lire le cours chaque jour. */
export const trackedAssets = (trades: Trade[], benchmark: string) => [...new Set([benchmark, ...trades.filter((t) => isOpen(t) || isWaiting(t)).map((t) => t.order.asset)])];

/** Clôtures par titre, de la plus ancienne à la plus récente. */
export type Closes = Record<string, [day: string, close: number][]>;
export const closeOn = (closes: Closes, asset: string, day: string) => closes[asset]?.findLast(([d]) => d <= day)?.[1];

export interface Paper {
  cash: number;
  value: number;
  /** La même somme placée sur le fonds de référence. Null tant que son cours manque. */
  reference: number | null;
  days: { day: string; value: number; reference: number | null }[];
  /** Plus forte baisse depuis un sommet, de 0 à 1. */
  drawdown: number;
  closed: number;
  executed: number;
  compliant: number;
  /** Dernière séance connue. */
  lastDay: string | null;
}

export function paperView(trades: Trade[], closes: Closes, start: string, benchmark: string): Paper {
  const base = closeOn(closes, benchmark, start) ?? closes[benchmark]?.[0]?.[1];
  const at = (day: string) => {
    const held = trades.filter((t) => t.fill?.bought && t.fill.bought.day <= day && !(t.fill.sold && t.fill.sold.day <= day));
    const last = closeOn(closes, benchmark, day);
    return {
      day,
      value: cents(paperCash(trades, day) + held.reduce((sum, t) => sum + t.order.quantity * (closeOn(closes, t.order.asset, day) ?? t.fill!.bought!.price), 0)),
      reference: base === undefined ? null : cents((ACTIVE.paperCash * (last ?? base)) / base),
    };
  };
  const sessions = [...new Set(Object.values(closes).flatMap((list) => list.map(([d]) => d)))].filter((d) => d > start).sort();
  const days = [{ ...at(start), value: ACTIVE.paperCash }, ...sessions.map(at)];
  let top = 0;
  let drawdown = 0;
  for (const d of days) {
    top = Math.max(top, d.value);
    drawdown = Math.max(drawdown, 1 - d.value / top);
  }
  const executed = trades.filter((t) => t.fill?.bought);
  const last = days.at(-1)!;
  return {
    cash: paperCash(trades),
    value: last.value,
    reference: last.reference,
    days,
    drawdown,
    closed: executed.filter((t) => t.fill!.state === "clos").length,
    executed: executed.length,
    compliant: executed.filter((t) => t.order.broken.length === 0 && !loweredExit(t.order)).length,
    lastDay: sessions.at(-1) ?? null,
  };
}

/** Montant déjà engagé sur un titre, ordres en attente compris. */
export const engaged = (trades: Trade[], asset: string, price: number) =>
  cents(trades.filter((t) => t.order.asset === asset && (isOpen(t) || isWaiting(t))).reduce((sum, t) => sum + t.order.quantity * price, 0));
/** Ce que coûterait l'ordre, et les règles qu'il dépasse. `held` : ce qui est déjà engagé sur ce titre. */
export function checkOrder(quantity: number, price: number, exit: number, value: number, held = 0) {
  const amount = quantity * price;
  const loss = Math.max(0, quantity * (price - exit)) + 2 * ACTIVE.fee;
  const broken: Broken[] = [];
  if (loss > value * ACTIVE.maxLoss) broken.push("perte");
  if (held + amount > value * ACTIVE.maxWeight) broken.push("taille");
  return { amount: cents(amount), loss: cents(loss), weight: (held + amount) / value, broken };
}

export interface Gate {
  text: string;
  done: boolean;
  detail?: string;
}
/** La poche court terme réelle, au prix de revient. */
export interface RealPocket {
  cost: number;
  contributed: number;
  realized: number;
  lastSale: string | null;
}
export interface ActiveStatus {
  /** 0 tant que le parcours n'est pas commencé. */
  level: number;
  gates: Gate[];
  /** Plafond de la poche réelle à ce niveau, en euros. */
  cap: number;
  /** Retour à la simulation après une forte perte réelle, jusqu'à ce jour. */
  setbackUntil: string | null;
}

const count = (n: number, total: number) => `${Math.min(n, total)} sur ${total}`;
const monthsSince = (from: string, to: string) => {
  const [a, b] = [new Date(from), new Date(to)];
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() - (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
};
export const lessonPassed = (p: Progress | null, n: number) => (p?.lessons[n] ?? 0) >= ACTIVE.quizPass;

/** Le niveau se recalcule à chaque fois : il ne dépend jamais du gain, qui tient surtout à la chance sur quelques semaines. */
export function activeStatus(progress: Progress | null, paper: Paper | null, plan: Plan | null, invested: number, real: RealPocket, today: string): ActiveStatus {
  if (!progress) return { level: 0, gates: [], cap: 0, setbackUntil: null };
  const passed = LESSONS.filter((_, i) => lessonPassed(progress, i + 1)).length;
  const lessons: Gate = { text: "Les 8 leçons lues, quiz réussis", done: passed === LESSONS.length, detail: count(passed, LESSONS.length) };
  if (!progress.simulationOn) return { level: 1, gates: [lessons], cap: 0, setbackUntil: null };

  const setback = real.contributed > 0 && -real.realized >= real.contributed * ACTIVE.setbackLoss && real.lastSale;
  const until = setback ? new Date(Date.parse(setback) + ACTIVE.setbackDays * 86_400_000).toISOString().slice(0, 10) : null;
  const setbackUntil = until && until > today ? until : null;

  if (!progress.realOn || setbackUntil) {
    const weeks = Math.max(0, Math.floor(daysBetween(progress.simulationOn, today) / 7));
    const p = paper ?? { closed: 0, executed: 0, compliant: 0, drawdown: 0 };
    return {
      level: 2,
      gates: [
        lessons,
        { text: "Règles respectées sur 9 ordres sur 10", done: p.executed > 0 && p.compliant / p.executed >= ACTIVE.compliance, detail: p.executed > 0 ? `${p.compliant} sur ${p.executed}` : "aucun ordre" },
        { text: "10 ordres fictifs clôturés", done: p.closed >= ACTIVE.closed, detail: count(p.closed, ACTIVE.closed) },
        { text: "8 semaines de simulation", done: weeks >= ACTIVE.weeks, detail: count(weeks, ACTIVE.weeks) },
        { text: "Baisse maximale du portefeuille sous 15 %", done: p.executed > 0 && p.drawdown < ACTIVE.drawdown, detail: `${(p.drawdown * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %` },
        { text: "Réserve complète, pas de crédit cher et premier versement à long terme", done: (plan?.shortTermCap ?? 0) > 0 },
      ],
      cap: 0,
      setbackUntil,
    };
  }
  const months = monthsSince(progress.realOn, today);
  const level = Math.min(5, 3 + Math.floor(months / ACTIVE.realMonths));
  const cap = Math.round(invested * ACTIVE.realShare[level - 3]!);
  return {
    level,
    gates: [
      ...(level < 5 ? [{ text: "3 mois à ce niveau", done: false, detail: count(months % ACTIVE.realMonths, ACTIVE.realMonths) }] : []),
      { text: "Poche réelle sous son plafond", done: real.cost <= cap },
    ],
    cap,
    setbackUntil: null,
  };
}
/** Toutes les conditions de la simulation sont remplies : la personne peut passer à l'argent réel, si elle le veut. */
export const canGoReal = (s: ActiveStatus) => s.level === 2 && !s.setbackUntil && s.gates.every((g) => g.done);
