import { isAside, type Plan, type Reserves } from "./plan.ts";
import type { SAVINGS } from "./portfolio.ts";
import type { Rules } from "./rules.ts";

type Book = (typeof SAVINGS)[number];

export interface Rung {
  envelope: Book;
  /** Null : MTM ne connaît pas le taux de ce livret. */
  rate: number | null;
  ceiling: number | null;
  open: boolean;
  held: number;
  /** Ce qu'il porterait avec la réserve complète, rangée dans l'ordre. */
  target: number;
}
export interface Ladder {
  /** Dans l'ordre où les remplir. */
  rungs: Rung[];
  /** Le livret où va le prochain euro. Null quand tous sont pleins. */
  next: Book | null;
  /** Ce qui dépasse tous les plafonds. */
  beyond: number;
  /** Déplacer cette somme vers un livret déjà ouvert et mieux payé, et ce que cela rapporte de plus par an. */
  move: { from: Book; to: Book; amount: number; yearly: number } | null;
}

/** En dessous, déplacer de l'argent d'un livret à l'autre ne change presque rien. */
const LEAST_GAIN = 5;

/** Où ranger l'argent sûr : le livret garanti qui rapporte le plus d'abord, jusqu'à son plafond, puis le suivant. */
export function savingsLadder(plan: Pick<Plan, "cushionTarget" | "lep" | "steps">, reserves: Reserves, rules: Rules): Ladder {
  const books = reserves.books ?? {};
  const rung = (envelope: Book, rate: number | null, ceiling: number | null): Rung => ({ envelope, rate, ceiling, open: books[envelope] !== undefined, held: Math.max(0, books[envelope] ?? 0), target: 0 });
  const guaranteed = [
    // Un LEP mis de côté ne reçoit rien : l'argent va au livret suivant en attendant.
    ...((plan.lep === "éligible" && !isAside(plan, "lep")) || reserves.hasLep ? [rung("LEP", rules.lep.rate, rules.lep.ceiling)] : []),
    rung("Livret A", rules.livretA.rate, rules.livretA.ceiling),
    rung("LDDS", rules.livretA.rate, rules.ldds.ceiling),
  ].sort((a, b) => b.rate! - a.rate!);

  // Un livret au taux inconnu garde ce qu'il porte : MTM ne sait pas s'il est mieux ou moins bien payé.
  const other = { ...rung("Autre livret", null, null), target: Math.max(0, books["Autre livret"] ?? 0) };
  let left = Math.max(plan.cushionTarget, reserves.savings) - other.target;
  for (const r of guaranteed) {
    r.target = Math.max(0, Math.min(left, r.ceiling!));
    left -= r.target;
  }
  const best = guaranteed.find((r) => r.held < r.ceiling!) ?? null;
  // Le livret le moins bien payé se vide en premier.
  const from = best?.open ? guaranteed.findLast((r) => r.held > 0 && r.rate! < best.rate!) : undefined;
  const amount = best && from ? Math.floor(Math.min(from.held, best.ceiling! - best.held)) : 0;
  const yearly = best && from ? Math.round((amount * (best.rate! - from.rate!)) / 100) : 0;
  return {
    // Un livret bancaire ordinaire n'est montré que s'il existe : MTM n'envoie personne vers lui.
    rungs: [...guaranteed, ...(books["Autre livret"] === undefined ? [] : [other])],
    next: best?.envelope ?? null,
    beyond: Math.max(0, left),
    move: yearly >= LEAST_GAIN ? { from: from!.envelope, to: best!.envelope, amount, yearly } : null,
  };
}

/** Le nom à mettre dans une phrase : « ton Livret A », « un LDDS à ouvrir ». */
export const bookPhrase = (ladder: Ladder): string | null => {
  const next = ladder.rungs.find((r) => r.envelope === ladder.next);
  return next ? (next.open ? `ton ${next.envelope}` : `un ${next.envelope}, à ouvrir`) : null;
};

/** Pour l'assistant et les conseils : des sortes de livrets, jamais le nom d'une banque ou d'un compte. */
export function describeLadder(ladder: Ladder, format: (v: number) => string): string[] {
  const percent = (v: number) => `${v.toLocaleString("fr-FR")} %`;
  return [
    "Où ranger la réserve, dans l'ordre calculé par MTM :",
    ...ladder.rungs.map((r) => `- ${r.envelope}${r.open ? "" : " (pas encore ouvert)"} : ${r.rate === null ? "taux inconnu de MTM" : `${percent(r.rate)}, plafond ${format(r.ceiling!)}`}. Aujourd'hui ${format(r.held)}, avec la réserve complète ${format(r.target)}.`),
    ladder.next ? `Prochain livret à remplir : ${ladder.next}.` : "Tous les livrets garantis sont pleins.",
    ...(ladder.move ? [`Déplacer ${format(ladder.move.amount)} du ${ladder.move.from} vers le ${ladder.move.to} rapporterait environ ${format(ladder.move.yearly)} de plus par an.`] : []),
  ];
}
