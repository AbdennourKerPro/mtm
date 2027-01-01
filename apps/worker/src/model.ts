/** Les modèles de Claude et leurs prix, en dollars par million de jetons. À changer ensemble. */
/** Conseils et recherches : peu de demandes, qui fixent les chiffres et les textes de tous les écrans. */
export const WRITER = { model: "claude-opus-5-6", input: 4, output: 20 } as const;
/** Assistant : des réponses tirées des textes de MTM, à moitié prix. */
export const CHAT = { model: "claude-sonnet-5-6", input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 } as const;
/** Dollars par recherche sur Internet, au même prix dans un lot. */
const SEARCH = 0.01;

/** Ce qu'a coûté une demande par lots : les jetons y sont à moitié prix. */
export const batchCost = (u: { input: number; output: number; searches: number }) => (u.input * WRITER.input + u.output * WRITER.output) / 2e6 + u.searches * SEARCH;
/** Au-delà, les demandes automatiques attendent le mois suivant. Un mois normal coûte environ 6 $. */
export const MONTHLY_CAP = 25;
