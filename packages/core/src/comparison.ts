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

export interface PlatformRow {
  id: PlatformId;
  /** Coût d'un achat de 500 € par mois, en euros par mois. Null si le PEA n'existe pas. */
  monthly: number | null;
  how: string;
  source: string;
  readOn: string;
}

/** Relevé à la main sur des comparateurs, fin 2026. Sert tant que Claude n'a pas relu la page officielle d'une plateforme. */
const BY_HAND: PlatformRow[] = [
  { id: "trade-republic", monthly: 0, how: "Achats programmés sans frais, dès 10 €. Un achat ponctuel coûte 1 €.", source: "https://www.vosfinancesperso.fr/pea/courtiers/trade-republic.html", readOn: "2026-12-04" },
  { id: "fortuneo", monthly: 0, how: "Premier ordre du mois offert jusqu’à 500 € avec l’offre Starter, puis 0,35 %.", source: "https://www.fortuneo.fr/bourse/ordre-offert-starter", readOn: "2026-12-25" },
  { id: "boursobank", monthly: 1.99, how: "Gratuit à l’achat sur une sélection d’ETF Amundi, dès 100 € par ordre. Il faut y ouvrir un compte bancaire.", source: "https://www.vosfinancesperso.fr/pea/courtiers/boursobank.html", readOn: "2026-12-04" },
  { id: "bourse-direct", monthly: 0.99, how: "Tarif par ordre jusqu’à 500 €.", source: "https://www.meilleur-pea.fr/", readOn: "2026-12-26" },
  { id: "lcl", monthly: 10, how: "Bourse Expert : 2,50 € par ordre, plus 7,50 € les mois avec moins de deux ordres.", source: "https://bourseradar.fr/pea/lcl", readOn: "2026-10-17" },
  { id: "revolut", monthly: null, how: "Pas de PEA. Pratique au quotidien, pas pour ce plan.", source: "https://bourseradar.fr/pea/revolut", readOn: "2026-12-08" },
];

/** Ce que l'écran compare, et ce que l'assistant en sait : du moins cher au plus cher. */
export function platformRows(comparison: Comparison | null): PlatformRow[] {
  return BY_HAND.map((r): PlatformRow => {
    const read = comparison?.platforms.find((p) => p.id === r.id);
    return read ? { id: r.id, monthly: read.pea ? yearlyFees(read) / 12 : null, how: read.how, source: read.source, readOn: read.readOn } : r;
  }).sort((a, b) => (a.monthly ?? 1e9) - (b.monthly ?? 1e9));
}

/** Relevé sur les pages des émetteurs le 27 décembre 2026, avant le premier relevé de Claude. */
const FUNDS: WorldFund[] = [
  { name: "iShares MSCI World Swap PEA UCITS ETF", isin: "IE0002XZSHO1", index: "MSCI World", fee: 0.2, size: null, source: "https://www.blackrock.com/fr/particuliers/products/335178/ishares-msci-world-swap-pea-ucits-etf", readOn: "2026-12-27" },
  { name: "Amundi PEA Monde (MSCI World) UCITS ETF", isin: "FR001400U5Q4", index: "MSCI World", fee: 0.2, size: 1985, source: "https://www.amundietf.fr/pdfDocuments/monthly-factsheet/FR001400U5Q4/FRA/FRA/INSTITUTIONNEL/ETF", readOn: "2026-12-27" },
];
export const fundRows = (comparison: Comparison | null): WorldFund[] =>
  (comparison?.funds.length ? comparison.funds : FUNDS).toSorted((a, b) => a.fee - b.fee || a.name.localeCompare(b.name, "fr"));
