import { ACTIVE, canGoReal, type Journey, journeyOf, lessonPassed, LESSONS, LEVELS } from "@mtm/core";
import { useMemo } from "react";
import { round } from "./format.ts";
import type { Snapshot } from "./store.ts";
import type { TrailData } from "./Trail.tsx";
import { usePlan } from "./usePlan.ts";

export function useJourney(store: Snapshot): Journey {
  const plan = usePlan(store)?.plan ?? null;
  const closes = store.advice?.market?.closes;
  return useMemo(
    () => journeyOf({ accounts: store.accounts, events: store.events, progress: store.progress, trades: store.trades, closes: closes ?? {}, plan, today: new Date().toLocaleDateString("sv-SE") }),
    [store.accounts, store.events, store.progress, store.trades, closes, plan],
  );
}

export const levelTrail = (level: number): TrailData => ({
  id: "court",
  points: LEVELS.map((name, i) => ({ name, state: i + 1 < level ? "fait" : i + 1 === level ? "maintenant" : "ensuite" })),
});

export type ActiveAction = "commencer" | "leçon" | "simuler" | "ordre" | "réel" | null;
export interface ActiveStep {
  title: string;
  text: string;
  /** Bouton de l'accueil, qui ouvre l'écran. */
  open: string;
  action: ActiveAction;
  button: string;
}

/** L'étape du moment, calculée : elle s'affiche quand Claude n'a rien rédigé. */
export function activeStep(store: Snapshot, { status, paper }: Journey): ActiveStep {
  const { level, cap, setbackUntil } = status;
  if (level === 0)
    return {
      title: "Découvre l’investissement actif",
      text: "Apprends les bases, puis entraîne-toi avec de l’argent fictif. Rien à risquer pour commencer.",
      open: "Voir le parcours",
      action: "commencer",
      button: "Commencer par les bases",
    };
  if (level === 1) {
    const next = LESSONS.findIndex((_, i) => !lessonPassed(store.progress, i + 1));
    return next < 0
      ? {
          title: "Passe à la simulation",
          text: `Tu as les bases. Tu reçois ${round(ACTIVE.paperCash)} fictifs pour t’entraîner sur de vrais cours.`,
          open: "Commencer la simulation",
          action: "simuler",
          button: "Commencer la simulation",
        }
      : { title: `Lis la leçon ${next + 1}`, text: `${LESSONS[next]}. Quelques minutes, puis un petit quiz.`, open: "Voir les leçons", action: "leçon", button: `Lire la leçon ${next + 1}` };
  }
  if (level === 2) {
    const placed = store.trades.filter((t) => t.fill?.bought || t.fill === null).length;
    if (canGoReal(status))
      return {
        title: "Tu peux passer aux petites mises",
        text: "Toutes les conditions sont remplies. Rien ne t’y oblige : la simulation reste ouverte autant que tu veux.",
        open: "Voir les conditions",
        action: "réel",
        button: "Voir ce que ça change",
      };
    return {
      title: setbackUntil ? "Reprends la simulation quatre semaines" : placed === 0 ? "Passe ton premier ordre fictif" : (paper?.closed ?? 0) < ACTIVE.closed ? `Passe ton ${placed + 1}e ordre fictif` : "Garde ta méthode",
      text: setbackUntil
        ? "Ta poche réelle a perdu plus d’un quart de tes versements. MTM te fait revenir à l’argent fictif, le temps de revoir ta méthode."
        : "Avant de valider, écris pourquoi tu achètes et à quel cours tu sortiras si tu as tort. Aucun argent réel n’est en jeu.",
      open: "Ouvrir la simulation",
      action: "ordre",
      button: "Passer un ordre fictif",
    };
  }
  return {
    title: cap > 0 ? `Reste sous ${round(cap)} en argent réel` : "Garde ta poche réelle à zéro",
    text: "C’est ton plafond à ce niveau. Continue d’écrire tes raisons et tes cours de sortie avant chaque achat.",
    open: "Voir mon parcours",
    action: "ordre",
    button: "Passer un ordre fictif",
  };
}
