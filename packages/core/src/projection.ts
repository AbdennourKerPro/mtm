import type { FlowView } from "./flows.ts";
import type { Plan, Reserves } from "./plan.ts";
import { type Account, inEuros, isSavings, type Portfolio } from "./portfolio.ts";
import type { Rules } from "./rules.ts";

/** Rendements annuels des placements, en %. Des hypothèses nommées, jamais des probabilités. */
export const HYPOTHESES = { low: 0, mid: 4, high: 7 } as const;
export type Hypothesis = keyof typeof HYPOTHESES;
/** Années montrées à l'écran. */
export const YEARS = [1, 5, 10] as const;
const MONTHS = 12 * YEARS[2];
/** Une mauvaise année en Bourse. Elle est déjà arrivée plusieurs fois. */
export const BAD_YEAR = 0.3;

export interface ProjectionPoint {
  /** Mois à partir d'aujourd'hui. */
  month: number;
  low: number;
  mid: number;
  high: number;
  /** Part placée en actions, avec l'hypothèse du milieu. */
  placed: number;
}
export interface Projection {
  /** Mis de côté chaque mois. */
  monthly: number;
  /** De 0 à 120 mois. */
  points: ProjectionPoint[];
  /** Dans combien de mois la réserve est complète. 0 : elle l'est déjà. Null : pas dans les dix ans. */
  cushion: number | null;
  /** Dans combien de mois vient le premier versement en actions. 0 : déjà commencé. Null : aucun de prévu. */
  invest: number | null;
  /** De l'argent dépasse le plafond des livrets : il est compté sans intérêts. */
  capped: boolean;
}

const median = (values: number[]) => {
  const v = values.toSorted((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
};
/** Ce qui est vraiment mis de côté : la médiane des trois derniers mois complets. Null en dessous de deux. */
export function observedPace(flows: FlowView | null): number | null {
  const known = (flows?.months ?? []).filter((m) => flows!.complete.includes(m.month)).slice(-3);
  return known.length < 2 ? null : Math.round(median(known.map((m) => m.saved)) / 10) * 10;
}

/** Une somme déplacée ou reçue en une fois, avant le premier mois. */
export interface Lump {
  amount: number;
  to: "livrets" | "placements";
  /** Prise sur les comptes courants. Sinon c'est de l'argent nouveau. */
  fromCurrent: boolean;
}

/**
 * Où mène le même versement répété chaque mois : la réserve d'abord, puis la répartition du plan.
 * Seuls les livrets et les placements bougent. Ni impôts, ni frais, ni inflation.
 */
export function project(s: { accounts: Account[]; portfolio: Portfolio; plan: Plan; rules: Rules }, monthly: number, lump?: Lump): Projection | null {
  const { plan, rules } = s;
  // Tant qu'un crédit cher court, l'argent mis de côté sert à le rembourser.
  if (monthly <= 0 || plan.steps.some((x) => x.id === "dettes" && x.state !== "fait")) return null;
  const value = (keep: (a: Account) => boolean) =>
    s.accounts.filter(keep).reduce((sum, a) => {
      const t = s.portfolio.accounts.get(a.id);
      return t ? sum + t.cash.plus(t.value).toNumber() : sum;
    }, 0);
  const savings = (envelope: Account["envelope"]) => value((a) => a.envelope === envelope && inEuros(a));
  const placed = value((a) => a.pocket === "long") + (lump?.to === "placements" ? lump.amount : 0);
  const other = value((a) => a.pocket !== "long" && !(isSavings(a.envelope) && inEuros(a))) - (lump?.fromCurrent ? lump.amount : 0);
  const hasLep = s.accounts.some((a) => a.envelope === "LEP");

  // Le LDDS suit par la loi le taux du Livret A. Le taux d'un autre livret n'est pas connu : il ne rapporte rien ici.
  let [lep, livretA, ldds, idle] = [savings("LEP"), savings("Livret A"), savings("LDDS"), savings("Autre livret")];
  const saved = () => lep + livretA + ldds + idle;
  let capped = false;
  /** Remplit les livrets dans l'ordre, sans dépasser leur plafond. */
  const store = (amount: number) => {
    let left = amount;
    const pour = (room: number) => {
      const part = Math.min(left, Math.max(0, room));
      left -= part;
      return part;
    };
    if (hasLep) lep += pour(rules.lep.ceiling - lep);
    livretA += pour(rules.livretA.ceiling - livretA);
    ldds += pour(rules.ldds.ceiling - ldds);
    if (left > 0) capped = true;
    idle += left;
  };
  if (lump?.to === "livrets") store(lump.amount);
  const equity = { low: placed, mid: placed, high: placed };
  const growth = (h: Hypothesis) => (1 + HYPOTHESES[h] / 100) ** (1 / 12);
  const point = (month: number): ProjectionPoint => ({ month, low: other + saved() + equity.low, mid: other + saved() + equity.mid, high: other + saved() + equity.high, placed: equity.mid });

  const points = [point(0)];
  let cushion: number | null = saved() >= plan.cushionTarget ? 0 : null;
  const started = s.accounts.some((a) => a.pocket === "long" && s.portfolio.accounts.get(a.id)?.cost.gt(0));
  let invest: number | null = placed > 0 || started ? 0 : null;
  const interest = { lep: 0, livretA: 0, ldds: 0 };
  for (let month = 1; month <= MONTHS; month++) {
    interest.lep += (lep * rules.lep.rate) / 1200;
    interest.livretA += (livretA * rules.livretA.rate) / 1200;
    interest.ldds += (ldds * rules.livretA.rate) / 1200;
    for (const h of ["low", "mid", "high"] as const) equity[h] *= growth(h);

    const missing = Math.max(0, plan.cushionTarget - saved());
    const invested = Math.max(0, monthly - missing) * plan.equityShare;
    for (const h of ["low", "mid", "high"] as const) equity[h] += invested;
    if (invested > 0) invest ??= month;
    store(monthly - invested);
    // Un livret verse ses intérêts une fois par an.
    if (month % 12 === 0) {
      [lep, livretA, ldds] = [lep + interest.lep, livretA + interest.livretA, ldds + interest.ldds];
      interest.lep = interest.livretA = interest.ldds = 0;
    }
    if (saved() >= plan.cushionTarget - 0.005) cushion ??= month;
    points.push(point(month));
  }
  return { monthly, points, cushion, invest, capped };
}

/** Le même jour, `n` mois plus tard, ou le dernier jour de ce mois. */
export function addMonths(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** En dessous de trois mois de versements, la répartition saute au moindre virement. */
const LEAST = 1000;
/**
 * Part des placements dans l'argent mis de côté au-delà de la réserve, en %, à côté de la part visée.
 * Null tant que la réserve n'est pas complète ou que les placements n'ont pas commencé.
 */
export function splitOf(plan: Plan, r: Reserves): { target: number; actual: number } | null {
  const placed = r.placed ?? r.invested;
  const base = placed + Math.max(0, r.savings - plan.cushionTarget);
  if (plan.equityShare === 0 || plan.cushionMissing > 0 || placed <= 0 || base < Math.max(LEAST, 3 * plan.capacity)) return null;
  return { target: Math.round(plan.equityShare * 100), actual: Math.round((100 * placed) / base) };
}
