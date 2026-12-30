import type { PlatformId } from "./comparison.ts";

/** Ce qu'il faut faire chez une plateforme. Relevé pour toutes à la fois : ce relevé ne dit rien du choix de la personne. */
export interface Procedure {
  id: PlatformId;
  /** Pièces demandées pour ouvrir un PEA. Vide : liste non trouvée. */
  papers: string[];
  /** Étapes d'ouverture. */
  open: string[];
  /** Programmer un achat chaque mois. Null : non trouvé. */
  schedule: string | null;
  /** Où trouver les relevés du PEA. Null : non trouvé. */
  statement: string | null;
  source: string;
  readOn: string;
}

/** Relevé à la main sur les sites officiels. Sert tant que Claude n'a pas lu une plateforme. */
const BY_HAND: Procedure[] = [
  {
    id: "boursobank",
    papers: ["Une pièce d’identité valable", "Un selfie, pris pendant la demande", "Un RIB, si on te le demande"],
    open: ["Ouvre d’abord un compte bancaire BoursoBank, il est obligatoire.", "Demande le PEA depuis ton espace, remplis le formulaire et envoie tes papiers.", "Signe en ligne, puis fais ton premier versement."],
    schedule: "Le « Plan d’Épargne » investit le 10 de chaque mois, dans des fonds de BoursoBank seulement. Pour un autre ETF, passe l’ordre toi-même.",
    statement: "Dans l’application : Services, Documents, puis Bourse. Un relevé de titres par trimestre, et un avis d’opéré par achat.",
    source: "https://www.boursobank.com/bourse/pea-plan-epargne-actions",
    readOn: "2026-12-31",
  },
  {
    id: "fortuneo",
    papers: [],
    open: ["Remplis le formulaire en ligne et signe-le.", "Envoie les papiers demandés.", "Verse au moins 100 € pour activer le PEA."],
    schedule: null,
    statement: "Sur le site de Fortuneo : un avis d’opéré par achat, un relevé d’espèces par mois et un relevé du PEA par trimestre.",
    source: "https://www.fortuneo.fr/bourse/plan-epargne-actions",
    readOn: "2026-12-31",
  },
  {
    id: "bourse-direct",
    papers: [],
    open: ["Ouvre le PEA en ligne.", "Enregistre le compte courant à ton nom d’où partira l’argent.", "Fais ton premier versement en espèces : il est obligatoire."],
    schedule: "Dans « Investissements programmés », touche « + », choisis le fonds, le montant et la période. L’achat passe le 5 du mois.",
    statement: "Ton relevé mensuel des opérations est consultable en ligne, dans ton espace.",
    source: "https://www.boursedirect.fr/fr/support/faq/compte-pea",
    readOn: "2026-12-31",
  },
  {
    id: "lcl",
    papers: [],
    open: ["Fais la demande en ligne, depuis ton espace LCL.", "Verse au moins 30 € à l’ouverture."],
    schedule: null,
    statement: null,
    source: "https://www.lcl.fr/bourse/plan-epargne-actions",
    readOn: "2026-12-31",
  },
];
export const procedureOf = (read: Procedure[] | null | undefined, id: PlatformId | null): Procedure | null =>
  id === null ? null : ((read ?? []).find((p) => p.id === id) ?? BY_HAND.find((p) => p.id === id) ?? null);
/** Toutes les démarches connues, pour l'assistant. */
export const procedures = (read: Procedure[] | null | undefined): Procedure[] => [...(read ?? []), ...BY_HAND.filter((b) => !(read ?? []).some((p) => p.id === b.id))];
