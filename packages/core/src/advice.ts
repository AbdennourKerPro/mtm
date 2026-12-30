import type { Highs } from "./monthly.ts";
import type { Closes } from "./active.ts";
import type { Comparison } from "./comparison.ts";
import type { Procedure } from "./procedures.ts";
import type { FlowView } from "./flows.ts";
import type { GestureId } from "./path.ts";
import type { Plan } from "./plan.ts";
import { daysBetween, type Fact } from "./rules.ts";
import type { StoredSignal } from "./watch.ts";

/** Les montants viennent toujours du plan : Claude les désigne par leur nom, l'écran affiche la valeur calculée. */
export const AMOUNTS = {
  capacity: "ce qui reste chaque mois",
  cushionPayment: "versement possible ce mois-ci vers la réserve",
  cushionMissing: "ce qui manque à la réserve",
  monthlyEquity: "part mensuelle à investir en actions une fois la réserve complète",
  monthlySafe: "part mensuelle à garder sur livrets une fois la réserve complète",
  shortTermCap: "plafond de la poche court terme en argent réel",
} as const;
export type AmountRef = keyof typeof AMOUNTS;
export const amountOf = (plan: Plan, ref: AmountRef): number => (ref === "cushionPayment" ? Math.min(plan.capacity, plan.cushionMissing) : plan[ref]);
/** Remplacé à l'écran par le montant calculé. */
export const AMOUNT_SLOT = "{montant}";

export interface Action {
  title: string;
  why: string;
  amount: AmountRef | null;
}

/** Une nouveauté publique ou une date à venir, avec sa source vérifiée. */
export interface News {
  id: string;
  title: string;
  summary: string;
  /** Jour concerné, AAAA-MM-JJ, s'il y en a un. */
  day: string | null;
  source: string;
  readOn: string;
}
export interface Landmarks {
  facts: Fact[];
  news: News[];
}

/** Le mode d'emploi d'un geste : MTM fixe le geste, Claude dit pourquoi et comment. */
export interface GestureAdvice {
  id: GestureId;
  why: string;
  how: string[];
  watch: string | null;
}
export interface Review {
  good: string;
  fix: string;
  next: string;
}
export interface Advice {
  court: Action | null;
  /** La nouveauté est recopiée : la liste de la semaine suivante peut arriver avant les conseils. */
  changes: { news: News; forYou: string }[];
  /** Absent des conseils écrits par étape, avant le parcours par gestes. */
  gestures?: GestureAdvice[];
  review: Review | null;
  /** L'action court terme s'efface dès que le niveau change. */
  forLevel: number;
}

export const ADVICE_KINDS = ["reperes", "conseils", "comparatifs", "demarches", "bilan"] as const;
export type AdviceKind = (typeof ADVICE_KINDS)[number];
export interface JobReport {
  kind: AdviceKind;
  state: "attente" | "envoi" | "envoyé" | "fait" | "échec";
  updatedAt: string;
  error: string | null;
  usage: { input: number; output: number; searches: number } | null;
}

/** Ce que le serveur prépare à l'avance. Hors du journal et des réglages synchronisés. */
export interface AdviceBundle {
  /** La clé de Claude est en place. */
  configured: boolean;
  facts: Fact[];
  news: News[];
  advice: (Advice & { writtenAt: string }) | null;
  /** Le texte exact envoyé à Claude pour ces conseils. */
  sent: string | null;
  comparison: Comparison | null;
  /** Démarches chez chaque plateforme. Absent d'une copie gardée avant ce relevé. */
  procedures?: Procedure[];
  jobs: JobReport[];
  market: {
    configured: boolean;
    /** Clôtures des titres de la simulation. */
    closes: Closes;
    error: string | null;
    /** Clôtures des titres réellement détenus, par titre du journal. Absent d'une copie gardée avant la valeur du jour. */
    held?: Closes;
    /** Titres détenus sans cours en euros chez le fournisseur. */
    unpriced?: string[];
    /** Plus haut d'un an de chaque titre détenu. */
    highs?: Highs;
  };
  /** Ce que MTM a remarqué depuis deux mois, du plus récent au plus ancien. */
  signals: StoredSignal[];
  /** Absent d'une copie gardée avant la lecture des mouvements. */
  flows?: FlowView | null;
  /** Le texte exact envoyé à Claude pour le bilan du mois. */
  sentReview?: string | null;
}

/** Le titre avec son montant calculé, ou null si ce montant n'a plus de sens. */
export function actionTitle(action: Action, plan: Plan, format: (v: number) => string): string | null {
  if (action.amount === null) return action.title;
  const value = amountOf(plan, action.amount);
  return value > 0 ? action.title.replaceAll(AMOUNT_SLOT, format(value)) : null;
}

/** Les taux qui ont bougé depuis moins d'un mois. */
export const recentChanges = (facts: Fact[], today: string) =>
  facts.filter((f): f is Fact & Required<Pick<Fact, "previous" | "changedOn">> => f.previous !== undefined && f.changedOn !== undefined && daysBetween(f.changedOn, today) <= 30);

/** Semaine ISO d'un jour, par exemple « 2026-S52 ». */
export function weekOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  // Le jeudi décide de l'année et du numéro de la semaine.
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return `${year}-S${String(Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7)).padStart(2, "0")}`;
}

/** Action de la semaine cochée, sous la clé « week:<semaine> ». Les semaines d'avant le parcours par gestes ont aussi « long ». */
export interface WeekLog {
  done: string[];
}
