/** Un fait public chiffré, avec sa source. Les identifiants sont fermés : rien d'autre ne peut entrer dans les calculs. */
export const FACTS = {
  livretATaux: { name: "Taux du Livret A", unit: "%", min: 0, max: 10 },
  livretAPlafond: { name: "Plafond du Livret A", unit: "€", min: 15_000, max: 40_000 },
  lddsPlafond: { name: "Plafond du LDDS", unit: "€", min: 8_000, max: 25_000 },
  lepTaux: { name: "Taux du LEP", unit: "%", min: 0, max: 12 },
  lepPlafond: { name: "Plafond du LEP", unit: "€", min: 5_000, max: 25_000 },
  lepRevenu: { name: "Revenu fiscal maximal pour un LEP, une part, métropole", unit: "€", min: 18_000, max: 35_000 },
  lepDemiPart: { name: "Supplément de ce plafond de revenu par demi-part", unit: "€", min: 4_000, max: 10_000 },
  peaPlafond: { name: "Plafond de versement du PEA", unit: "€", min: 100_000, max: 300_000 },
  pfu: { name: "Prélèvement forfaitaire unique sur les gains de placement", unit: "%", min: 10, max: 60 },
  prelevementsSociaux: { name: "Prélèvements sociaux sur les gains d'un PEA", unit: "%", min: 5, max: 40 },
  taxeAchat: { name: "Taxe sur les transactions financières, à l'achat d'actions françaises", unit: "%", min: 0.1, max: 2 },
  bceDepot: { name: "Taux de dépôt de la Banque centrale européenne", unit: "%", min: -1, max: 10 },
  inflation: { name: "Inflation en France sur un an", unit: "%", min: -5, max: 20 },
} as const;
export type FactId = keyof typeof FACTS;
export const isFactId = (v: unknown): v is FactId => typeof v === "string" && Object.hasOwn(FACTS, v);

export interface Fact {
  id: FactId;
  value: number;
  /** Adresse de la page ou de la série lue. */
  source: string;
  /** Jour de lecture, AAAA-MM-JJ. */
  readOn: string;
  /** Valeur précédente et jour où MTM a vu le changement. */
  previous?: number;
  changedOn?: string;
}

/** Lus directement à la source, chaque jour. Une valeur trouvée autrement ne les remplace jamais. */
export const OFFICIAL_FACTS: readonly FactId[] = ["livretATaux", "lepTaux", "bceDepot"];

export interface Rules {
  /** Dernier relevé des taux du Livret A et du LEP. */
  checkedOn: string;
  livretA: { rate: number; ceiling: number };
  /** Son taux est celui du Livret A. */
  ldds: { ceiling: number };
  lep: { rate: number; ceiling: number; base: number; perHalfPart: number };
  /** Part de la poche court terme dans ce qui est placé. */
  shortTermShare: number;
}

/** Règles relevées à la main : elles servent tant qu'aucun relevé automatique n'existe. */
export const RULES: Rules = {
  checkedOn: "2026-12-25",
  livretA: { rate: 1.7, ceiling: 22_950 },
  ldds: { ceiling: 12_000 },
  lep: { rate: 2.5, ceiling: 10_000, base: 23_028, perHalfPart: 6_149 },
  shortTermShare: 0.05,
};

const inRange = (id: FactId, value: number) => Number.isFinite(value) && value >= FACTS[id].min && value <= FACTS[id].max;
const DEFAULTS: Partial<Record<FactId, number>> = {
  livretAPlafond: RULES.livretA.ceiling,
  lddsPlafond: RULES.ldds.ceiling,
  lepPlafond: RULES.lep.ceiling,
  lepRevenu: RULES.lep.base,
  lepDemiPart: RULES.lep.perHalfPart,
};
/** Un plafond officiel bouge de quelques pour cent par an : un écart de plus d'un quart trahit une mauvaise lecture. */
export const isPlausible = (id: FactId, value: number) => {
  const known = DEFAULTS[id];
  return inRange(id, value) && (known === undefined || Math.abs(value - known) <= known / 4);
};

/** Ajoute des relevés aux précédents, en gardant la trace de ce qui a changé. */
export function mergeFacts(before: Fact[], fresh: Fact[]): Fact[] {
  const known = new Map(before.map((f) => [f.id, f]));
  for (const f of fresh) {
    if (!isPlausible(f.id, f.value)) continue;
    const old = known.get(f.id);
    const { id, value, source, readOn } = f;
    known.set(id, {
      id,
      value,
      source,
      readOn,
      ...(old && old.value !== value
        ? { previous: old.value, changedOn: readOn }
        : old?.changedOn !== undefined && old.previous !== undefined
          ? { previous: old.previous, changedOn: old.changedOn }
          : {}),
    });
  }
  return [...known.values()];
}

/** Les règles du plan, avec les derniers faits vérifiés. */
export function currentRules(facts: Fact[]): Rules {
  const get = (id: FactId, fallback: number) => facts.find((f) => f.id === id && isPlausible(id, f.value))?.value ?? fallback;
  const dates = facts.filter((f) => f.id === "livretATaux" || f.id === "lepTaux").map((f) => f.readOn);
  return {
    checkedOn: dates.length === 2 ? dates.sort()[0]! : RULES.checkedOn,
    livretA: { rate: get("livretATaux", RULES.livretA.rate), ceiling: get("livretAPlafond", RULES.livretA.ceiling) },
    ldds: { ceiling: get("lddsPlafond", RULES.ldds.ceiling) },
    lep: {
      rate: get("lepTaux", RULES.lep.rate),
      ceiling: get("lepPlafond", RULES.lep.ceiling),
      base: get("lepRevenu", RULES.lep.base),
      perHalfPart: get("lepDemiPart", RULES.lep.perHalfPart),
    },
    shortTermShare: RULES.shortTermShare,
  };
}

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** Au-delà de 35 jours sans relevé, un taux a pu changer. */
export const rulesAreStale = (rules: Rules, today: string) => daysBetween(rules.checkedOn, today) > 35;

/** Impôt sur les intérêts et les gains, en % : le prélèvement forfaitaire, et la part de prélèvements sociaux qu'il contient. */
export const taxOn = (facts: Fact[]) => {
  const get = (id: FactId, written: number) => facts.find((f) => f.id === id)?.value ?? written;
  return { flat: get("pfu", 31.4), social: get("prelevementsSociaux", 18.6) };
};

/** Plafond de revenu fiscal de référence pour ouvrir un LEP, en métropole. */
export const lepCeiling = (parts: number, rules: Rules = RULES) => rules.lep.base + Math.round((parts - 1) * 2) * rules.lep.perHalfPart;
