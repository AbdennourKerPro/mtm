/** Des faits à comparer, jamais un choix fait à la place de la personne. */
export const PLATFORM_NAMES = {
  "trade-republic": "Trade Republic",
  fortuneo: "Fortuneo",
  boursobank: "BoursoBank",
  "bourse-direct": "Bourse Direct",
  lcl: "LCL",
  revolut: "Revolut",
} as const;
export type PlatformId = keyof typeof PLATFORM_NAMES;

export interface PlatformFees {
  id: PlatformId;
  /** Faux si la plateforme ne propose pas de PEA. */
  pea: boolean;
  /** Frais d'un achat de 500 € passé une fois par mois dans un PEA, en euros. */
  perOrder: number;
  /** Frais fixes d'un mois avec ce seul achat, en euros. */
  perMonth: number;
  how: string;
  source: string;
  readOn: string;
}
export interface WorldFund {
  name: string;
  isin: string;
  index: string;
  /** Frais annuels, en %. */
  fee: number;
  /** Taille du fonds, en millions d'euros. */
  size: number | null;
  source: string;
  readOn: string;
}
export interface Comparison {
  platforms: PlatformFees[];
  funds: WorldFund[];
}

/** Douze achats de 500 €, un par mois. */
export const yearlyFees = (p: Pick<PlatformFees, "perOrder" | "perMonth">) => Math.round((p.perOrder + p.perMonth) * 1200) / 100;

/** Contrôle la clé d'un code ISIN : une faute de recopie est écartée. */
export function isIsin(v: unknown): v is string {
  if (typeof v !== "string" || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(v)) return false;
  const digits = [...v].map((c) => Number.parseInt(c, 36)).join("");
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits.at(-1 - i)) * (i % 2 ? 2 : 1);
    sum += d > 9 ? d - 9 : d;
  }
  return sum % 10 === 0;
}
