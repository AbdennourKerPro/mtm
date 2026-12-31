import type { SAVINGS } from "./portfolio.ts";
import { lepCeiling, RULES, type Rules } from "./rules.ts";

/** Montants en euros entiers : le plan donne des ordres de grandeur, le journal fait foi pour les comptes. */
export interface Profile {
  /** Revenus nets par mois. */
  income: number;
  /** Dépenses par mois, loyer et abonnements compris. */
  expenses: number;
  /** Revenus réguliers (salaire, pension) ou variables. */
  steady: boolean;
  /** Crédit à la consommation ou découvert régulier. */
  costlyDebt: boolean;
  /** Dans combien d'années l'argent placé pourrait servir. */
  horizon: "court" | "moyen" | "long";
  /** Réaction à une baisse de 30 %. */
  reaction: "vendre" | "attendre" | "racheter";
  /** Pour le LEP, facultatif. */
  taxIncome?: number;
  taxParts?: number;
}

export interface Reserves {
  /** Total des livrets. */
  savings: number;
  /** Ce que porte chaque sorte de livret ouvert, en euros. */
  books?: Partial<Record<(typeof SAVINGS)[number], number>>;
  hasLep: boolean;
  hasPea: boolean;
  /** Capital placé à long terme, au prix de revient. */
  invested: number;
  /** Le même capital à sa valeur du jour. Absent : au prix de revient. */
  placed?: number;
}

export type StepId = "dettes" | "reserve" | "lep" | "pea" | "investir";
export interface Step {
  id: StepId;
  /** « de côté » : la personne ne peut pas s'en occuper pour l'instant, le plan passe à la suite. */
  state: "fait" | "maintenant" | "ensuite" | "de côté";
}
export interface Plan {
  /** Ce qui reste chaque mois, jamais négatif. */
  capacity: number;
  overspending: boolean;
  cushionMonths: number;
  cushionTarget: number;
  cushionMissing: number;
  /** Mois pour compléter la réserve en y mettant tout ce qui reste. Null si rien ne reste. */
  monthsToCushion: number | null;
  /** Part de l'épargne mensuelle vers des actions, le reste allant sur les livrets. */
  equityShare: number;
  monthlyEquity: number;
  monthlySafe: number;
  lep: "éligible" | "non éligible" | "à vérifier";
  /** Montant maximal de la poche court terme, zéro tant qu'elle est fermée. */
  shortTermCap: number;
  steps: Step[];
}

const EQUITY = { vendre: 0.5, attendre: 0.7, racheter: 0.9 } as const;

/** Investir s'appuie sur ces étapes : mises de côté, elles le font attendre. */
const BEFORE_INVESTING: readonly StepId[] = ["dettes", "reserve", "pea"];

export function buildPlan(p: Profile, r: Reserves, rules: Rules = RULES, aside: readonly StepId[] = []): Plan {
  const capacity = Math.max(0, p.income - p.expenses);
  const cushionMonths = p.steady ? 3 : 6;
  const cushionTarget = cushionMonths * p.expenses;
  const cushionMissing = Math.max(0, cushionTarget - r.savings);
  // Un argent dont on aura besoin dans moins de cinq ans ne va pas en actions.
  const equityShare = p.horizon === "court" ? 0 : p.horizon === "moyen" ? Math.min(0.5, EQUITY[p.reaction]) : EQUITY[p.reaction];
  const monthlyEquity = Math.round(capacity * equityShare);
  const lep =
    p.taxIncome === undefined || p.taxParts === undefined ? "à vérifier" : p.taxIncome <= lepCeiling(p.taxParts, rules) ? "éligible" : "non éligible";

  const investing = equityShare > 0;
  const ready = !p.costlyDebt && cushionMissing === 0;
  const shortTermOpen = ready && r.invested > 0;

  const steps: Step[] = [];
  const add = (id: StepId, done: boolean) => steps.push({ id, state: done ? "fait" : aside.includes(id) ? "de côté" : "ensuite" });
  if (p.costlyDebt) add("dettes", false);
  // Le LEP passe avant : c'est le meilleur endroit où ranger la réserve.
  if (lep !== "non éligible" || r.hasLep) add("lep", r.hasLep);
  add("reserve", cushionMissing === 0);
  if (investing) {
    add("pea", r.hasPea);
    add("investir", ready && r.hasPea && r.invested > 0);
  }
  const waits = steps.some((s) => s.state === "de côté" && BEFORE_INVESTING.includes(s.id));
  const next = steps.find((s) => s.state === "ensuite" && !(s.id === "investir" && waits));
  if (next) next.state = "maintenant";

  return {
    capacity,
    overspending: p.expenses > p.income,
    cushionMonths,
    cushionTarget,
    cushionMissing,
    monthsToCushion: cushionMissing === 0 ? 0 : capacity === 0 ? null : Math.ceil(cushionMissing / capacity),
    equityShare,
    monthlyEquity,
    monthlySafe: capacity - monthlyEquity,
    lep,
    shortTermCap: shortTermOpen ? Math.round(r.invested * rules.shortTermShare) : 0,
    steps,
  };
}

/** L'étape où en est la personne. Quand tout est franchi, il reste à verser chaque mois. Null quand le reste attend. */
export const currentStep = (plan: Plan): Step | null => plan.steps.find((s) => s.state === "maintenant") ?? plan.steps.find((s) => s.id === "investir" && s.state === "fait") ?? null;
export const isAside = (plan: Pick<Plan, "steps">, id: StepId) => plan.steps.some((s) => s.id === id && s.state === "de côté");
