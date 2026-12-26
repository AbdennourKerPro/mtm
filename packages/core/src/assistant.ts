export interface AssistantStatus {
  /** Faux tant que la clé manque dans les secrets du Worker. */
  configured: boolean;
  /** Le texte exact envoyé avec chaque question. */
  situation: string;
}
export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}
/** Une ligne JSON par morceau de réponse. Sans ligne finale "done" ou "error", la réponse a été coupée. */
export type AssistantChunk = { text: string } | { error: string } | { done: true };

export const QUESTION_LIMIT = 2_000;
/** Au-delà, il faut ouvrir une nouvelle conversation : chaque question renvoie toutes les précédentes. */
export const QUESTIONS_PER_CHAT = 20;
