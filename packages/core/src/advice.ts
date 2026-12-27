import type { Fact } from "./rules.ts";

/** Ce que le serveur prépare à l'avance : relevés publics, conseils, cours. Hors du journal et des réglages synchronisés. */
export interface AdviceBundle {
  facts: Fact[];
}
