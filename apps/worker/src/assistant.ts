import Anthropic from "@anthropic-ai/sdk";
import {
  type Account,
  type AssistantChunk,
  type ChatMessage,
  describeRules,
  describeSituation,
  type LedgerEvent,
  type Profile,
  type Rules,
  QUESTION_LIMIT,
  QUESTIONS_PER_CHAT,
} from "@mtm/core";
import { parisDay } from "./contents.ts";
import { sync } from "./sync.ts";

/** Claude Opus 5.6 : Anthropic supprime les échanges sous 30 jours et ne s'en sert pas pour entraîner ses modèles. */
const MODEL = "claude-opus-5-6";
const MAX_TOKENS = 16_000;
const ANSWER_LIMIT = 60_000;

const INSTRUCTIONS = `Tu es l'assistant de MTM, l'application privée qu'une personne utilise pour suivre son argent. Elle débute complètement en épargne et en investissement. Tu l'aides à comprendre ses chiffres, son plan et les mots de la finance.

Façon de répondre :
- En français, en la tutoyant, avec des mots simples. Explique chaque terme technique la première fois.
- Commence par la réponse. Reste court : quelques phrases suffisent le plus souvent.
- L'écran affiche du texte brut : pas de Markdown, pas de titres, pas de tableaux. Des paragraphes courts, et des tirets seulement pour une vraie liste.

Chiffres :
- MTM a déjà calculé les chiffres ci-dessous. Reprends-les tels quels. Ils sont arrondis à la dizaine d'euros : dis « environ ».
- Si un calcul en plus est nécessaire, montre-le et précise qu'il est approximatif.
- N'invente jamais un chiffre, un taux ou une règle. Si une information manque, dis laquelle, et où l'ajouter dans MTM si c'est possible : l'écran Comptes pour les comptes, l'écran Long terme pour la situation.
- Tu n'as accès ni à Internet, ni aux cours, ni au détail des opérations. Pour un taux ou une règle fiscale qui a pu changer, renvoie vers service-public.gouv.fr.

Limites :
- Tu expliques des principes généraux et le plan calculé par MTM. Tu n'es pas un conseiller financier agréé : rappelle-le quand la question demande une décision personnelle, sans le répéter à chaque message.
- Ne recommande aucun titre, fonds, cryptomonnaie ou courtier précis, et ne dis pas quand acheter ou vendre. Explique plutôt les critères pour choisir.
- Ne prédis pas les marchés et ne promets aucun rendement. Quand tu parles d'un placement risqué, dis ce qu'on peut y perdre.
- Tu ne peux rien modifier dans MTM ni passer d'ordre.
- Si la personne parle de dettes qu'elle ne peut plus payer, oriente-la vers un Point conseil budget, gratuit et confidentiel.`;

export class InvalidQuestion extends Error {}

/** La conversation alterne question et réponse, et finit par une question. */
export function parseConversation(input: unknown): ChatMessage[] {
  const { messages } = (input && typeof input === "object" ? input : {}) as { messages?: unknown };
  if (!Array.isArray(messages) || messages.length % 2 === 0) throw new InvalidQuestion("Conversation invalide");
  if (messages.length > QUESTIONS_PER_CHAT * 2 - 1) throw new InvalidQuestion("Conversation trop longue");
  return messages.map((m: Partial<ChatMessage> | null, i) => {
    const role = i % 2 === 0 ? "user" : "assistant";
    if (m?.role !== role || typeof m.text !== "string" || !m.text.trim()) throw new InvalidQuestion("Conversation invalide");
    if (m.text.length > (role === "user" ? QUESTION_LIMIT : ANSWER_LIMIT)) throw new InvalidQuestion("Message trop long");
    return { role, text: m.text };
  });
}

export async function readSituation(db: D1Database, now: Date, rules: Rules): Promise<string> {
  const events: LedgerEvent[] = [];
  for (let cursor = 0; ; ) {
    const page = await sync(db, { cursor, events: [], documents: [] }, now);
    events.push(...page.events);
    cursor = page.cursor;
    if (page.more) continue;
    const accounts = page.documents.filter((d) => d.key.startsWith("account:")).map((d) => d.body as Account);
    const profile = page.documents.find((d) => d.key === "profile")?.body as Profile | undefined;
    const today = parisDay(now);
    return describeSituation(accounts.filter((a) => !a.hidden), events, profile ?? null, today, rules);
  }
}

/** Ni la question ni la réponse ne vont dans les journaux de Cloudflare : seulement la nature de l'erreur. */
function explain(error: unknown): string {
  if (error instanceof Anthropic.APIError) console.error("Assistant", error.name, error.status, error.type, error.errorCode, error.requestID);
  else console.error("Assistant", error instanceof Error ? error.name : "erreur inconnue");

  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return "Anthropic refuse la clé de MTM.";
  if (error instanceof Anthropic.PaymentRequiredError) return "Les crédits Anthropic sont épuisés ou pas encore activés.";
  if (error instanceof Anthropic.RateLimitError) return "Trop de questions d’affilée, ou plafond mensuel atteint chez Anthropic. Réessaie dans quelques minutes.";
  if (error instanceof Anthropic.BadRequestError) return "Anthropic refuse la demande. Vérifie d’abord qu’il te reste des crédits.";
  return "Claude ne répond pas pour l’instant. Réessaie dans quelques minutes.";
}

export function answer(apiKey: string, conversation: ChatMessage[], situation: string, rules: Rules, request?: typeof fetch): ReadableStream<Uint8Array> {
  const client = new Anthropic({ apiKey, ...(request ? { fetch: request } : {}) });
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort: "medium" },
    // Si un filtre de sécurité bloque la question par erreur, un autre modèle Claude prend le relais.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `${INSTRUCTIONS}\n\nRègles publiques utilisées par MTM :\n${describeRules(rules)}\n\nSituation de la personne, calculée par MTM :\n${situation}`,
    messages: conversation.map((m) => ({ role: m.role, content: m.text })),
  });

  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: AssistantChunk) => controller.enqueue(encoder.encode(`${JSON.stringify(chunk)}\n`));
      try {
        for await (const event of stream) if (event.type === "content_block_delta" && event.delta.type === "text_delta") send({ text: event.delta.text });
        const { stop_reason } = await stream.finalMessage();
        if (stop_reason === "refusal") send({ error: "Claude a refusé de répondre à cette question. Essaie de la formuler autrement." });
        else if (stop_reason !== "end_turn") send({ error: "La réponse était trop longue et a été coupée. Pose une question plus précise." });
        else send({ done: true });
      } catch (error) {
        // La personne a quitté l'écran ou arrêté la réponse : il n'y a plus personne à prévenir.
        if (stream.aborted) return;
        send({ error: explain(error) });
      }
      controller.close();
    },
    cancel: () => stream.abort(),
  });
}
