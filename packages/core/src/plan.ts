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
  hasLep: boolean;
  hasPea: boolean;
  /** Capital placé à long terme, au prix de revient. */
  invested: number;
}

/** Règles et taux publics. À relire quand `checkedOn` vieillit : le taux du Livret A change en février et en août. */
export const RULES = {
  checkedOn: "2026-12-25",
  livretA: { rate: 1.7, ceiling: 22_950, until: "2027-01-31" },
  lep: { rate: 2.5, ceiling: 10_000, base: 23_028, perHalfPart: 6_149 },
  /** Part de la poche court terme dans ce qui est placé. */
  shortTermShare: 0.05,
} as const;

/** Plafond de revenu fiscal de référence pour ouvrir un LEP, en métropole. */
export const lepCeiling = (parts: number) => RULES.lep.base + Math.round((parts - 1) * 2) * RULES.lep.perHalfPart;

export type StepId = "dettes" | "reserve" | "lep" | "pea" | "investir" | "court";
export interface Step {
  id: StepId;
  state: "fait" | "maintenant" | "ensuite" | "déconseillé";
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

export function buildPlan(p: Profile, r: Reserves): Plan {
  const capacity = Math.max(0, p.income - p.expenses);
  const cushionMonths = p.steady ? 3 : 6;
  const cushionTarget = cushionMonths * p.expenses;
  const cushionMissing = Math.max(0, cushionTarget - r.savings);
  // Un argent dont on aura besoin dans moins de cinq ans ne va pas en actions.
  const equityShare = p.horizon === "court" ? 0 : p.horizon === "moyen" ? Math.min(0.5, EQUITY[p.reaction]) : EQUITY[p.reaction];
  const monthlyEquity = Math.round(capacity * equityShare);
  const lep =
    p.taxIncome === undefined || p.taxParts === undefined ? "à vérifier" : p.taxIncome <= lepCeiling(p.taxParts) ? "éligible" : "non éligible";

  const investing = equityShare > 0;
  const ready = !p.costlyDebt && cushionMissing === 0;
  const shortTermOpen = ready && r.invested > 0;

  const steps: Step[] = [];
  const add = (id: StepId, done: boolean) => steps.push({ id, state: done ? "fait" : "ensuite" });
  if (p.costlyDebt) add("dettes", false);
  // Le LEP passe avant : c'est le meilleur endroit où ranger la réserve.
  if (lep !== "non éligible" || r.hasLep) add("lep", r.hasLep);
  add("reserve", cushionMissing === 0);
  if (investing) {
    add("pea", r.hasPea);
    add("investir", ready && r.hasPea && r.invested > 0);
  }
  const next = steps.find((s) => s.state === "ensuite");
  if (next) next.state = "maintenant";
  steps.push({ id: "court", state: shortTermOpen ? "ensuite" : "déconseillé" });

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
    shortTermCap: shortTermOpen ? Math.round(r.invested * RULES.shortTermShare) : 0,
    steps,
  };
}
