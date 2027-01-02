import { type Comparison, PLATFORM_NAMES, type PlatformId } from "./comparison.ts";
import { type Fact, type Rules, taxOn } from "./rules.ts";
import type { Ladder } from "./savings.ts";

/** Une tranche de solde. `upTo` null : sans limite. */
export interface CashTier {
  upTo: number | null;
  /** Taux affiché, avant impôt, en % par an. */
  rate: number;
}
/** Ce qui se relève tout seul : le taux permanent de la formule gratuite. */
export interface CashRate {
  id: PlatformId;
  tiers: CashTier[];
  /** Vrai si toute la somme est couverte par une garantie des dépôts. */
  guaranteed: boolean;
  source: string;
  readOn: string;
}
export interface CashOffer extends CashRate {
  how: string;
  /** La BCE a changé son taux après ce relevé : celui de l'offre a pu suivre. */
  stale: boolean;
}

/** Relevé à la main sur les pages officielles le 2 janvier 2027. Offres de bienvenue laissées de côté. */
const BY_HAND: (CashRate & { how: string })[] = [
  {
    id: "trade-republic",
    tiers: [{ upTo: null, rate: 2.75 }],
    guaranteed: false,
    how: "L’argent reste disponible. Il est réparti entre des banques, où il est garanti jusqu’à 100 000 € par banque, et des fonds monétaires, qui ne sont pas couverts par cette garantie. Tu ne choisis pas la répartition.",
    source: "https://traderepublic.com/fr-fr/interets",
    readOn: "2027-01-02",
  },
  {
    id: "revolut",
    tiers: [{ upTo: 500, rate: 2.25 }, { upTo: null, rate: 0.75 }],
    guaranteed: true,
    how: "Compte d’épargne de la formule gratuite, garanti jusqu’à 100 000 €. Les formules payantes ont un meilleur taux, mais sur une petite somme leur abonnement coûte plus qu’il ne rapporte.",
    source: "https://cdn.revolut.com/terms_and_conditions/pdf/fiche_d_information_sur_les_d_p_ts_du_compte_d_pargne_5f56b412_1.2.4_1790714651_fr.pdf",
    readOn: "2027-01-02",
  },
];
export const CASH_IDS: readonly PlatformId[] = BY_HAND.map((o) => o.id);

/** Le dernier relevé remplace celui fait à la main. */
export function cashOffers(comparison: Comparison | null, facts: Fact[]): CashOffer[] {
  const moved = facts.find((f) => f.id === "bceDepot")?.changedOn;
  return BY_HAND.map((hand) => {
    const offer = { ...hand, ...comparison?.cash?.find((c) => c.id === hand.id) };
    return { ...offer, stale: moved !== undefined && moved > offer.readOn };
  });
}

/** Ce que rapporte une somme en un an, avant impôt, tranche par tranche. */
export function yearlyInterest(tiers: CashTier[], amount: number): number {
  let from = 0;
  let sum = 0;
  for (const { upTo, rate } of tiers) {
    const to = upTo ?? Number.POSITIVE_INFINITY;
    sum += (Math.max(0, Math.min(amount, to) - from) * rate) / 100;
    from = to;
  }
  return sum;
}

export interface CashRow {
  name: string;
  /** Null pour un livret réglementé. */
  offer: CashOffer | null;
  tiers: CashTier[];
  /** En % par an sur cette somme, impôt déduit. */
  net: number;
  /** En euros sur un an, impôt déduit. */
  yearly: number;
}
/** Sans réserve visée ni épargne, la comparaison porte sur cet exemple. */
export const CASH_SAMPLE = 5000;

/** Les livrets garantis et les comptes rémunérés, sur la même somme et après impôt, du plus au moins rentable. */
export function compareCash(ladder: Ladder, comparison: Comparison | null, facts: Fact[]): { amount: number; sample: boolean; rows: CashRow[] } {
  const wanted = Math.round(ladder.rungs.reduce((sum, r) => sum + r.target, ladder.beyond));
  const amount = wanted || CASH_SAMPLE;
  const kept = 1 - taxOn(facts).flat / 100;
  const row = (name: string, offer: CashOffer | null, tiers: CashTier[], share: number): CashRow => {
    const yearly = yearlyInterest(tiers, amount) * share;
    return { name, offer, tiers, yearly, net: (100 * yearly) / amount };
  };
  const rows = [
    ...ladder.rungs.flatMap((r) => (r.rate === null ? [] : [row(r.envelope, null, [{ upTo: r.ceiling, rate: r.rate }], 1)])),
    ...cashOffers(comparison, facts).map((o) => row(PLATFORM_NAMES[o.id], o, o.tiers, kept)),
  ];
  return { amount, sample: wanted === 0, rows: rows.sort((a, b) => b.yearly - a.yearly) };
}

/** En euros par an : en dessous, changer de banque ne vaut pas la peine. */
export const CASH_GAIN = 20;
export interface BetterCash {
  offer: CashOffer;
  /** Le livret dépassé, et son taux. */
  envelope: string;
  rate: number;
  net: number;
  yearly: number;
}
/** Une offre entièrement garantie qui rapporte nettement plus, après impôt, que l'argent déjà sur un livret. */
export function betterCash(ladder: Ladder, comparison: Comparison | null, facts: Fact[]): BetterCash | null {
  const kept = 1 - taxOn(facts).flat / 100;
  const next = ladder.rungs.find((r) => r.envelope === ladder.next);
  const found = cashOffers(comparison, facts)
    .filter((o) => o.guaranteed && !o.stale)
    .flatMap((offer) =>
      ladder.rungs.flatMap((r): BetterCash[] => {
        if (r.rate === null || r.held <= 0) return [];
        const yearly = yearlyInterest(offer.tiers, r.held) * kept;
        const net = (100 * yearly) / r.held;
        const gain = yearly - (r.held * r.rate) / 100;
        // Un livret mieux payé a encore de la place : c'est lui qu'il faut remplir.
        return gain < CASH_GAIN || (next && next.rate! >= net) ? [] : [{ offer, envelope: r.envelope, rate: r.rate, net, yearly: gain }];
      }),
    );
  return found.sort((a, b) => b.yearly - a.yearly)[0] ?? null;
}

const n = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
/** « 2,25 % jusqu’à 500 €, puis 0,75 % ». */
export const tiersText = (tiers: CashTier[]): string =>
  tiers.map((t, i) => `${i > 0 ? "puis " : ""}${n(t.rate)} %${t.upTo === null ? "" : ` jusqu’à ${n(t.upTo)} €`}`).join(", ");

/** Pour l'assistant : les mêmes offres, sans rien de la personne. */
export function describeCash(comparison: Comparison | null, facts: Fact[], rules: Rules): string[] {
  const kept = 1 - taxOn(facts).flat / 100;
  return [
    `COMPTES RÉMUNÉRÉS, À CÔTÉ DES LIVRETS (impôt compté : ${n(taxOn(facts).flat)} %. Livret A, à comparer : ${n(rules.livretA.rate)} % sans impôt)`,
    ...cashOffers(comparison, facts).map(
      (o) =>
        `- ${PLATFORM_NAMES[o.id]} : ${tiersText(o.tiers)} avant impôt, soit ${tiersText(o.tiers.map((t) => ({ ...t, rate: t.rate * kept })))} après. ${o.guaranteed ? "Entièrement garanti dans la limite légale." : "Pas entièrement garanti."} ${o.how} Lu le ${o.readOn}.${o.stale ? " La BCE a changé son taux depuis : ce taux a pu bouger." : ""}`,
    ),
  ];
}

/** Ce que les frais ne disent pas d'une plateforme. Des faits relevés à la main, avec leurs sources. */
export const PLATFORM_NOTES: Partial<Record<PlatformId, { points: string[]; sources: string[]; readOn: string }>> = {
  "trade-republic": {
    points: [
      "Dans le PEA, l’argent en attente ne rapporte rien. Le taux annoncé sur les liquidités concerne l’argent gardé hors du PEA.",
      "Son PEA propose environ 150 ETF. Vérifie que le tien en fait partie avant d’ouvrir.",
      "Déplacer ton PEA vers une autre plateforme peut prendre de un à quatre mois, selon les sources.",
      "Les avis sur son service client sont partagés.",
      "Son Livret A est tenu par AXA Banque, au même taux que partout. Une personne n’a droit qu’à un seul Livret A : il faut d’abord fermer l’ancien, et tu n’y gagnes aucun intérêt de plus.",
    ],
    sources: ["https://www.francetransactions.com/bourse/courtiers/pea-trade-republic.html", "https://support.traderepublic.com/fr-fr/3270-Instruments-%C3%A9ligibles", "https://finance-heros.fr/avis-courtier/avis-pea-trade-republic/", "https://assets.traderepublic.com/assets/files/PressRelease_LivretA_FR_FR.pdf"],
    readOn: "2027-01-02",
  },
};
