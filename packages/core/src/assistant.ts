import { LESSONS } from "./active.ts";

export interface AssistantStatus {
  /** Faux tant que la clé manque dans les secrets du Worker. */
  configured: boolean;
  /** Le texte exact envoyé avec chaque question. */
  situation: string;
}
export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  /** Écran d'où la question a été posée. */
  from?: string;
}
/** Une ligne JSON par morceau de réponse. Sans ligne finale "done" ou "error", la réponse a été coupée. */
export type AssistantChunk =
  | { text: string }
  /** Un « et si » calculé par MTM : le texte exact rendu à Claude. */
  | { calculation: string }
  | { error: string; cost?: number }
  /** Coût estimé de la réponse, en dollars. */
  | { done: true; cost: number };

export const QUESTION_LIMIT = 2_000;
/** Au-delà, il faut ouvrir une nouvelle conversation : chaque question renvoie toutes les précédentes. */
export const QUESTIONS_PER_CHAT = 20;

/** Les écrans et leur nom, partout le même : menu, titres, liens de l'assistant. */
export const SCREENS = {
  "/": "Accueil",
  "/long-terme": "Long terme",
  "/court-terme": "Court terme",
  "/comptes": "Comptes",
  "/historique": "Historique",
  "/carnet": "Carnet de route",
  "/reglages": "Notifications",
  "/assistant": "Assistant",
} as const;
export type ScreenPath = keyof typeof SCREENS;
export const lessonNumber = (path: string) => Number(path.match(/^\/court-terme\/lecon\/([1-8])$/)?.[1] ?? 0);
/** Null pour une adresse que MTM ne connaît pas. */
export const screenName = (path: string): string | null =>
  Object.hasOwn(SCREENS, path) ? SCREENS[path as ScreenPath] : lessonNumber(path) > 0 ? `Leçon ${lessonNumber(path)} : ${LESSONS[lessonNumber(path) - 1]}` : null;

export type AnswerPart = string | { path: string; name: string };
/** Claude désigne un écran par son adresse, [[/comptes]] : l'application en fait un lien. Une adresse inconnue disparaît. */
export function answerParts(text: string): AnswerPart[] {
  // Pendant l'écriture, un repère à moitié reçu ne s'affiche pas.
  const whole = text.replace(/\[(\[[^\]\s]*\]?)?$/, "");
  return whole.split(/\[\[([^\]\s]*)\]\]/).flatMap((part, i): AnswerPart[] => {
    if (i % 2 === 0) return part ? [part] : [];
    const name = screenName(part);
    return name && part !== "/assistant" ? [{ path: part, name }] : [];
  });
}
