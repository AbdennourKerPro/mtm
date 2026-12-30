import { Decimal } from "decimal.js";
import { activeOperations, type LedgerEvent } from "./events.ts";
import type { FlowView } from "./flows.ts";
import type { Choices } from "./path.ts";
import type { Plan, Reserves } from "./plan.ts";
import { type Account, isSavings } from "./portfolio.ts";
import { addMonths, splitOf } from "./projection.ts";
import { daysBetween, type Rules } from "./rules.ts";
import { bookPhrase, savingsLadder } from "./savings.ts";

/** Le rendez-vous du mois et le bilan de l'année : tenir le plan dans la durée, sans rien deviner du marché. */
export const RHYTHM = {
  /** Un versement fait quelques jours avant la date compte pour ce mois. */
  early: 7,
  /** Part du montant prévu à partir de laquelle un virement est fait. */
  share: 0.8,
  /** Jours laissés à un achat automatique avant de demander s'il est passé. */
  automatic: 5,
  /** Jours où l'oubli d'un versement se rappelle encore. */
  remind: 14,
  /** Jours où le bilan de l'année reste une nouvelle. */
  review: 30,
  /** Baisse sous le plus haut d'un an à partir de laquelle MTM le dit. */
  fall: 0.1,
  /** Au-delà, c'est plus probablement une division du titre qu'une baisse. */
  split: 0.7,
} as const;

export interface MonthPart {
  /** Prévu par le plan. */
  amount: number;
  /** Vu sur les comptes ou noté, en euros. */
  seen: number;
  /** `invisible` : MTM ne lit pas les mouvements, il ne peut pas le savoir. */
  state: "à faire" | "vu" | "noté" | "invisible";
  /** Jour du constat. */
  on: string | null;
}
export interface MonthCard {
  /** AAAA-MM. */
  month: string;
  /** Jour choisi pour ce mois, AAAA-MM-JJ. */
  day: string;
  /** L'achat se fait tout seul chez la plateforme. */
  automatic: boolean;
  /** Vers le fonds. Null si le plan ne le prévoit pas. */
  fund: MonthPart | null;
  /** Vers le livret à remplir, avec son nom dans une phrase. */
  safe: (MonthPart & { book: string }) | null;
  /** Tout ce que MTM peut constater est fait, pour à peu près le montant prévu. */
  done: boolean;
}

export interface MonthInput {
  plan: Plan;
  reserves: Reserves;
  rules: Rules;
  choices: Choices;
  accounts: Account[];
  events: Iterable<LedgerEvent>;
  flows: FlowView | null;
  today: string;
}
const onDay = (month: string, day: number) => `${month}-${String(day).padStart(2, "0")}`;
const longIds = (accounts: Account[]) => new Set(accounts.filter((a) => a.pocket === "long").map((a) => a.id));
const longBuys = (accounts: Account[], events: Iterable<LedgerEvent>) => {
  const long = longIds(accounts);
  return activeOperations(events).filter((e): e is Extract<LedgerEvent, { type: "buy" }> => e.type === "buy" && long.has(e.payload.accountId));
};

/** Le versement du mois, une fois le fonds et le jour fixés. Null avant. */
export function monthCard({ plan, reserves, rules, choices, accounts, events, flows, today }: MonthInput): MonthCard | null {
  const investing = plan.steps.find((s) => s.state === "maintenant") ?? plan.steps.find((s) => s.id === "investir");
  if (investing?.id !== "investir" || !longIds(accounts).size || !choices.fund || !choices.day || plan.capacity <= 0 || plan.cushionMissing > 0) return null;

  const buys = longBuys(accounts, events);
  const now = today.slice(0, 7);
  const next = addMonths(`${now}-01`, 1).slice(0, 7);
  const before = addMonths(`${now}-01`, -1).slice(0, 7);
  const opens = (month: string) => daysBetween(today, onDay(month, choices.day!)) <= RHYTHM.early;
  // Le mois affiché change une semaine avant sa date. Au tout premier achat, il n'y a pas de mois passé à rattraper.
  const month = opens(next) ? next : opens(now) || buys.length === 0 ? now : before;
  const day = onDay(month, choices.day);
  const until = onDay(addMonths(`${month}-01`, 1).slice(0, 7), choices.day);
  const inside = (d: string) => daysBetween(d, day) <= RHYTHM.early && daysBetween(d, until) > RHYTHM.early;

  const long = longIds(accounts);
  const savings = new Set(accounts.filter((a) => isSavings(a.envelope)).map((a) => a.id));
  const moves = (flows?.moves ?? []).filter((m) => m.nature === "épargne" && m.amount < 0 && inside(m.day));
  const part = (amount: number, list: typeof moves): MonthPart => {
    const seen = Math.round(list.reduce((sum, m) => sum - m.amount, 0));
    return { amount, seen, state: seen >= RHYTHM.share * amount ? "vu" : flows ? "à faire" : "invisible", on: list[0]?.day ?? null };
  };

  const bought = buys.filter((e) => inside(e.date));
  const spent = bought.reduce((sum, e) => sum.plus(new Decimal(e.payload.quantity).times(e.payload.price).plus(e.payload.fees)), new Decimal(0));
  const fund = plan.monthlyEquity <= 0 ? null : bought.length > 0 ? { amount: plan.monthlyEquity, seen: spent.round().toNumber(), state: "noté" as const, on: bought.at(-1)!.date } : part(plan.monthlyEquity, moves.filter((m) => m.target && long.has(m.target)));
  // Sans mouvements lus, l'achat reste à noter : c'est lui qui dit que le mois est fait.
  if (fund?.state === "invisible") fund.state = "à faire";
  const book = bookPhrase(savingsLadder(plan, reserves, rules));
  const safe = plan.monthlySafe <= 0 ? null : { ...part(plan.monthlySafe, moves.filter((m) => !m.target || savings.has(m.target))), book: book ?? "un livret" };
  const settled = (p: MonthPart | null) => p === null || p.state !== "à faire";
  return {
    month,
    day,
    automatic: choices.way === "maison" || choices.way === "deleguee" || choices.auto === true,
    fund,
    safe,
    done: (fund === null || (fund.state === "noté" && fund.seen >= RHYTHM.share * fund.amount)) && settled(safe),
  };
}
/** Le geste attendu maintenant : le jour venu, ou quelques jours après s'il devait se faire tout seul. */
export function monthDue(card: MonthCard | null, today: string): boolean {
  if (!card || card.fund?.state !== "à faire") return false;
  const late = daysBetween(card.day, today) - (card.automatic ? RHYTHM.automatic : 0);
  return late >= 0 && late <= RHYTHM.remind;
}

export interface YearReview {
  /** Nombre d'années depuis le premier achat. */
  years: number;
  /** Du premier jour inclus au jour anniversaire exclu. */
  from: string;
  on: string;
  /** Achats de l'année, frais compris. */
  invested: number;
  /** Frais d'achat, de vente et de tenue de compte notés au journal. */
  fees: number;
  /** Mois de l'année avec un achat. */
  months: number;
  split: { target: number; actual: number } | null;
}
/** Le bilan au dernier anniversaire du premier achat. Null la première année. */
export function yearReview({ plan, reserves, accounts, events, today }: Pick<MonthInput, "plan" | "reserves" | "accounts" | "events" | "today">): YearReview | null {
  const buys = longBuys(accounts, events);
  const first = buys.map((e) => e.date).sort()[0];
  if (!first) return null;
  let years = 0;
  while (addMonths(first, 12 * (years + 1)) <= today) years++;
  if (years === 0) return null;
  const [from, on] = [addMonths(first, 12 * (years - 1)), addMonths(first, 12 * years)];
  const inside = (e: LedgerEvent) => e.date >= from && e.date < on;
  const long = longIds(accounts);
  const year = buys.filter(inside);
  const sum = (list: Decimal[]) => Decimal.sum(0, ...list);
  const fees = activeOperations(events).flatMap((e) => {
    if (!inside(e) || !("accountId" in e.payload) || !long.has(e.payload.accountId)) return [];
    return e.type === "buy" || e.type === "sell" ? [new Decimal(e.payload.fees)] : e.type === "fee" ? [new Decimal(e.payload.amount).abs()] : [];
  });
  return {
    years,
    from,
    on,
    invested: sum(year.map((e) => new Decimal(e.payload.quantity).times(e.payload.price).plus(e.payload.fees))).round().toNumber(),
    fees: sum(fees).toDecimalPlaces(2).toNumber(),
    months: new Set(year.map((e) => e.date.slice(0, 7))).size,
    split: splitOf(plan, reserves),
  };
}
/** Vers où diriger la suite. Jamais une vente. */
export const splitAdvice = ({ actual, target }: { actual: number; target: number }) =>
  actual > target ? "Mets tes prochains versements sur un livret, sans rien vendre, pour revenir vers ton plan." : "Oriente tes prochains versements vers tes placements, petit à petit, pour revenir vers ton plan.";

/** Le plus haut d'un an de chaque titre détenu : [jour, clôture]. */
export type Highs = Record<string, readonly [string, number]>;
/** La baisse depuis ce plus haut, de 0 à 1. Null si elle ne mérite pas d'être dite. */
export function fallOf(high: readonly [string, number] | undefined, close: number | undefined): number | null {
  if (!high || !close || high[1] <= 0) return null;
  const fall = Math.round(10_000 * (1 - close / high[1])) / 10_000;
  return fall >= RHYTHM.fall && fall < RHYTHM.split ? fall : null;
}
