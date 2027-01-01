/** Le modèle de tous les appels à Claude : conseils, recherches et assistant. */
export const MODEL = "claude-opus-5-6";
/** Dollars par million de jetons : lus, mis en cache, relus du cache, écrits. À changer avec le modèle. */
export const PRICES = { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 };
/** Dollars par recherche sur Internet, au même prix dans un lot. */
const SEARCH = 0.01;

/** Ce qu'a coûté une demande par lots : les jetons y sont à moitié prix. */
export const batchCost = (u: { input: number; output: number; searches: number }) => (u.input * PRICES.input + u.output * PRICES.output) / 2e6 + u.searches * SEARCH;
/** Au-delà, les demandes automatiques attendent le mois suivant. Un mois normal coûte environ 6 $. */
export const MONTHLY_CAP = 25;
