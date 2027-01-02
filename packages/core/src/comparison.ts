import type { CashRate } from "./cash.ts";
import type { Way } from "./path.ts";
import { HYPOTHESES } from "./projection.ts";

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
  /** Frais du même achat pour 100 € et 1 000 €. Absents des relevés d'avant 2027, comme tout ce qui suit. */
  at100?: number;
  at1000?: number;
  /** Un compte bancaire à la plateforme est obligatoire pour ouvrir le PEA. */
  account?: boolean;
  /** Droits de garde, en % par an de ce qui est placé. */
  custody?: number;
  /** Achat automatique d'un ETF dans le PEA. Null : aucune offre trouvée. */
  auto?: AutoOffer | null;
  /** Fonds de la plateforme en versement automatique. */
  house?: ManagedOffer | null;
  /** Gestion déléguée dans le PEA. */
  managed?: ManagedOffer | null;
}
export interface AutoOffer {
  /** Versement minimal, en euros par mois. Zéro : aucun montant annoncé. */
  min: number;
  /** Frais d'un achat automatique de 500 €, en euros. */
  perOrder: number;
}
export interface ManagedOffer {
  /** Tous frais annuels compris, en % de ce qui est placé. */
  yearly: number;
  /** Par mois pour un fonds en automatique, au départ pour une gestion déléguée. */
  min: number;
  source: string;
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
  /** Vrai s'il réinvestit les dividendes, faux s'il les verse. */
  reinvests?: boolean;
  /** Où il est dans une sélection à tarif réduit, et les frais d'un achat de 500 €. */
  deals?: { platform: PlatformId; perOrder: number; min: number }[];
}
export interface Comparison {
  platforms: PlatformFees[];
  funds: WorldFund[];
  /** Taux des comptes rémunérés. Absent des relevés d'avant 2027, ou quand aucun n'a été trouvé. */
  cash?: CashRate[];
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

export interface PlatformRow extends PlatformFees {
  /** Coût d'un achat de 500 € par mois, en euros par mois. Null si le PEA n'existe pas. */
  monthly: number | null;
}

/** Relevé à la main sur les pages officielles, sinon sur des comparateurs. Sert tant que Claude n'a pas relu une plateforme. */
const BY_HAND: PlatformFees[] = [
  {
    id: "trade-republic", pea: true, at100: 1, perOrder: 1, at1000: 1, perMonth: 0, account: true, auto: { min: 1, perOrder: 0 }, house: null, managed: null,
    how: "Achats programmés sans frais. Un achat ponctuel coûte 1 €.",
    source: "https://assets.traderepublic.com/assets/files/250109_TradeRepublic_PressRelease_BirthdayAnnouncement_FR_FR.pdf", readOn: "2026-12-31",
  },
  {
    id: "fortuneo", pea: true, at100: 0, perOrder: 0, at1000: 3.5, perMonth: 0, auto: null, house: null, managed: null,
    how: "Premier ordre du mois offert jusqu’à 500 € avec l’offre Starter, puis 0,35 %.",
    source: "https://www.fortuneo.fr/files/tarifs_fortuneo.pdf", readOn: "2026-12-31",
  },
  {
    id: "boursobank", pea: true, at100: 0.5, perOrder: 1.99, at1000: 5, perMonth: 0, account: true, auto: null,
    house: { yearly: 0.59, min: 10, source: "https://www.boursobank.com/bourse/plan-epargne" },
    managed: { yearly: 1.2, min: 100, source: "https://www.boursobank.com/bourse/pea-plan-epargne-actions/gestion-profilee" },
    how: "1,99 € par achat jusqu’à 500 €. Gratuit sur une sélection d’ETF Amundi, dès 100 € par achat.",
    source: "https://www.boursorama.com/content/brochure_tarifaire/boursorama_bt.pdf", readOn: "2026-12-31",
  },
  {
    id: "bourse-direct", pea: true, at100: 0.5, perOrder: 0.99, at1000: 1.9, perMonth: 0, account: false, auto: { min: 0, perOrder: 0 }, house: null, managed: null,
    how: "0,99 € par achat jusqu’à 500 €. Achats programmés sans frais sur une sélection d’ETF, dès le prix d’une part.",
    source: "https://www.boursedirect.fr/pdf/tarifs_bd.pdf", readOn: "2026-12-31",
  },
  {
    id: "lcl", pea: true, at100: 0.5, perOrder: 2.5, at1000: 5, perMonth: 0.42, custody: 0.4, auto: null, house: null,
    managed: { yearly: 1.65, min: 10_000, source: "https://www.lcl.fr/bourse/gestion-sous-mandat" },
    how: "0,50 % par achat, plus des droits de garde : 0,40 % par an et 5 € par fonds, d’après le guide tarifaire de janvier 2027.",
    source: "https://portail-lcl-web.cdn.prismic.io/portail-lcl-web/Xkz346U2ekiUmWWN_53898_Guidetarifaire_Particulier_Janv2027_V15.pdf", readOn: "2026-12-31",
  },
  { id: "revolut", pea: false, perOrder: 0, perMonth: 0, how: "Pas de PEA. Pratique au quotidien, pas pour ce plan.", source: "https://bourseradar.fr/pea/revolut", readOn: "2026-12-08" },
];

/** Ce que l'écran compare, et ce que l'assistant en sait : du moins cher au plus cher. Un relevé remplace ce qu'il précise, et rien d'autre. */
export function platformRows(comparison: Comparison | null): PlatformRow[] {
  return BY_HAND.map((r): PlatformRow => {
    const read = comparison?.platforms.find((p) => p.id === r.id);
    // Les frais fixes d'un relevé comprennent déjà les droits de garde.
    const row = read ? { ...r, custody: undefined, ...read } : r;
    return { ...row, monthly: row.pea ? yearlyFees(row) / 12 : null };
  }).sort((a, b) => (a.monthly ?? 1e9) - (b.monthly ?? 1e9) || PLATFORM_NAMES[a.id].localeCompare(PLATFORM_NAMES[b.id], "fr"));
}

/** Frais d'un achat de cette taille : le tarif du palier relevé juste au-dessus. */
export function orderFee(p: PlatformFees, amount: number): number {
  if (amount <= 100 && p.at100 !== undefined) return p.at100;
  if (amount <= 500) return p.perOrder;
  const at1000 = p.at1000 ?? p.perOrder * 2;
  return amount <= 1000 ? at1000 : (at1000 * amount) / 1000;
}
const scaled = (at500: number, amount: number) => (at500 * Math.max(amount, 500)) / 500;

export const COST_YEARS = 10;
/** Frais cumulés d'un même versement répété, frais annuels compris, si les placements rapportent l'hypothèse du milieu. */
export function costOver(c: { monthly: number; perOrder?: number; perMonth?: number; yearly?: number }, years = COST_YEARS): number {
  const { monthly, perOrder = 0, perMonth = 0, yearly = 0 } = c;
  let [capital, fees] = [0, 0];
  for (let month = 0; month < years * 12; month++) {
    capital = (capital + Math.max(0, monthly - perOrder - perMonth)) * (1 + HYPOTHESES.mid / 100) ** (1 / 12);
    const held = (capital * yearly) / 1200;
    capital -= held;
    fees += perOrder + perMonth + held;
  }
  return Math.round(fees);
}

/** Une banque lue par MTM est la même enseigne que cette plateforme. */
const BRANDS: Record<PlatformId, RegExp> = {
  "trade-republic": /trade ?republic/i,
  fortuneo: /fortuneo/i,
  boursobank: /bourso/i,
  "bourse-direct": /bourse ?direct/i,
  lcl: /\blcl\b|cr[ée]dit lyonnais/i,
  revolut: /revolut/i,
};
export const isBrand = (id: PlatformId, bank: string) => BRANDS[id].test(bank);

export interface Wishes {
  way: Way;
  /** Versement mensuel en actions, en euros. */
  monthly: number;
  /** Null : pas encore répondu, aucune plateforme n'est écartée pour cela. */
  newBank: boolean | null;
  auto: boolean | null;
  /** Banques déjà connectées, et celle vers laquelle un changement est en cours. */
  banks: string[];
  nextBank?: string | null;
}
export interface RankedPlatform {
  row: PlatformRow;
  /** Frais sur dix ans, fonds compris. */
  cost: number;
  /** Versement de départ ou mensuel demandé, en euros. */
  min: number | null;
  /** Page où l'offre de cette façon a été lue. */
  source: string;
  cheapest: boolean;
  tied: boolean;
  mine: "actuelle" | "future" | null;
}
export interface Ranking {
  kept: RankedPlatform[];
  out: { row: PlatformRow; why: string }[];
}

/** Un écart de quelques euros sur dix ans ne départage rien. */
const TIE = 5;
const fundFee = (comparison: Comparison | null) => fundRows(comparison)[0]!.fee;

/** Trie par frais, d'après les réponses. Un calcul sur des tarifs datés, jamais un avis sur le service. */
export function rankPlatforms(comparison: Comparison | null, w: Wishes): Ranking {
  const out: Ranking["out"] = [];
  const kept: RankedPlatform[] = [];
  const mineOf = (id: PlatformId) => (w.banks.some((b) => isBrand(id, b)) ? "actuelle" : w.nextBank && isBrand(id, w.nextBank) ? "future" : null);
  for (const row of platformRows(comparison)) {
    const mine = mineOf(row.id);
    const offer = w.way === "maison" ? row.house : w.way === "deleguee" ? row.managed : null;
    const wants = w.way === "libre" && w.auto === true;
    const auto = w.way === "libre" ? row.auto : null;
    const why = !row.pea
      ? "Pas de PEA."
      : w.way !== "libre" && !offer
        ? "Cette façon de faire n’a pas été trouvée dans son PEA."
        : w.newBank === false && row.account && !mine
          ? "Elle demande d’y ouvrir un compte bancaire."
          : wants && !auto
            ? "Aucun achat automatique d’un ETF trouvé dans son PEA."
            : (w.way === "maison" || wants) && (offer ?? auto)!.min > w.monthly
              ? `Elle demande au moins ${(offer ?? auto)!.min} € par mois.`
              : null;
    if (why) out.push({ row, why });
    else {
      // Un fonds monde vendu à tarif réduit chez cette plateforme compte : c'est lui que le plan achète.
      const deals = fundRows(comparison).flatMap((f) => f.deals?.filter((d) => d.platform === row.id && d.min <= w.monthly) ?? []);
      const scheduled = auto && auto.min <= w.monthly ? scaled(auto.perOrder, w.monthly) : Infinity;
      const buy = wants ? scheduled : Math.min(scheduled, orderFee(row, w.monthly), ...deals.map((d) => scaled(d.perOrder, w.monthly)));
      const cost = offer ? costOver({ monthly: w.monthly, yearly: offer.yearly }) : costOver({ monthly: w.monthly, perOrder: buy, perMonth: row.perMonth, yearly: fundFee(comparison) + (row.custody ?? 0) });
      kept.push({ row, cost, min: (offer ?? (wants ? auto : null))?.min ?? null, source: offer?.source ?? row.source, cheapest: false, tied: false, mine });
    }
  }
  const name = (k: RankedPlatform) => PLATFORM_NAMES[k.row.id];
  const least = Math.min(...kept.map((k) => k.cost));
  const first = kept.filter((k) => k.cost <= least + TIE);
  // À frais égaux, l'ordre alphabétique : rien d'autre ne les départage.
  kept.sort((a, b) => Number(first.includes(b)) - Number(first.includes(a)) || (first.includes(a) ? 0 : a.cost - b.cost) || name(a).localeCompare(name(b), "fr"));
  for (const k of first) Object.assign(k, { cheapest: true, tied: first.length > 1 });
  return { kept, out };
}

/** Ce que coûte chaque façon de faire, au tarif relevé le plus bas. Null : aucune offre relevée. */
export const wayCost = (comparison: Comparison | null, way: Way, monthly: number): { cost: number; at: PlatformId } | null => {
  const best = rankPlatforms(comparison, { way, monthly, newBank: null, auto: null, banks: [] }).kept.toSorted((a, b) => a.cost - b.cost)[0];
  return best ? { cost: best.cost, at: best.row.id } : null;
};

/** Frais d'un achat de ce fonds chez cette plateforme : tarif normal, sélection à tarif réduit ou achat automatique, le plus bas. */
export function purchaseFee(comparison: Comparison | null, platform: PlatformId | null, isin: string, amount: number): number {
  const row = platformRows(comparison).find((p) => p.id === platform);
  if (!row) return 0;
  const deal = fundRows(comparison).find((f) => f.isin === isin)?.deals?.find((d) => d.platform === platform && d.min <= amount);
  const auto = row.auto && row.auto.min <= amount ? row.auto.perOrder : Infinity;
  return Math.round(100 * Math.min(orderFee(row, amount), deal ? scaled(deal.perOrder, amount) : Infinity, scaled(auto, amount))) / 100;
}

export interface RankedFund {
  fund: WorldFund;
  cost: number;
  /** Tarif réduit chez la plateforme choisie. */
  deal: boolean;
  cheapest: boolean;
  tied: boolean;
}
/** Les fonds monde comparés, par coût total chez la plateforme choisie : frais du fonds et frais d'achat. */
export function rankFunds(comparison: Comparison | null, platform: PlatformId | null, monthly: number): RankedFund[] {
  const row = platformRows(comparison).find((p) => p.id === platform);
  const ranked = fundRows(comparison).map((fund): RankedFund => {
    const deal = fund.deals?.find((d) => d.platform === platform && d.min <= monthly);
    const perOrder = purchaseFee(comparison, platform, fund.isin, monthly);
    return { fund, cost: costOver({ monthly, perOrder, perMonth: row?.perMonth, yearly: fund.fee + (row?.custody ?? 0) }), deal: deal !== undefined, cheapest: false, tied: false };
  });
  ranked.sort((a, b) => a.cost - b.cost || a.fund.name.localeCompare(b.fund.name, "fr"));
  const first = ranked.filter((r) => r.cost <= ranked[0]!.cost + TIE);
  for (const r of first) Object.assign(r, { cheapest: true, tied: first.length > 1 });
  return ranked;
}

/** Relevé sur les pages des émetteurs le 27 décembre 2026, avant le premier relevé de Claude. */
const FUNDS: WorldFund[] = [
  { name: "iShares MSCI World Swap PEA UCITS ETF", isin: "IE0002XZSHO1", index: "MSCI World", fee: 0.2, size: null, source: "https://www.blackrock.com/fr/particuliers/products/335178/ishares-msci-world-swap-pea-ucits-etf", readOn: "2026-12-27" },
  { name: "Amundi PEA Monde (MSCI World) UCITS ETF", isin: "FR001400U5Q4", index: "MSCI World", fee: 0.2, size: 1985, source: "https://www.amundietf.fr/pdfDocuments/monthly-factsheet/FR001400U5Q4/FRA/FRA/INSTITUTIONNEL/ETF", readOn: "2026-12-27", deals: [{ platform: "boursobank", perOrder: 0, min: 100 }] },
];
export const fundRows = (comparison: Comparison | null): WorldFund[] =>
  (comparison?.funds.length ? comparison.funds : FUNDS).toSorted((a, b) => a.fee - b.fee || a.name.localeCompare(b.name, "fr"));
