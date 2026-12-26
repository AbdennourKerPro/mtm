import type { AssistantChunk, ChatMessage } from "@mtm/core";
import { useRef, useState } from "react";

const EXPIRED = "Ta session a expiré. Reconnecte-toi, puis repose ta question.";
const CUT = "La connexion a été coupée avant la fin de la réponse. Réessaie.";

async function* read(body: ReadableStream<Uint8Array>): AsyncGenerator<AssistantChunk> {
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as AssistantChunk;
  }
}

/** La conversation vit en mémoire : elle survit au changement d'écran, pas à la fermeture de l'application. */
export function useAssistant() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  /** Réponse en cours d'écriture, null quand rien n'est en route. */
  const [partial, setPartial] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || running.current) return;
    const abort = new AbortController();
    running.current = abort;
    const conversation: ChatMessage[] = [...messages, { role: "user", text }];
    setMessages(conversation);
    setDraft("");
    setError(null);
    setPartial("");

    let answer = "";
    let failure: string | null = CUT;
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: conversation }),
        redirect: "manual",
        signal: abort.signal,
      });
      if (res.type === "opaqueredirect" || res.status === 401) failure = EXPIRED;
      else if (!res.ok || !res.body) failure = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? CUT;
      else
        for await (const chunk of read(res.body)) {
          if ("text" in chunk) setPartial((answer += chunk.text));
          else failure = "error" in chunk ? chunk.error : null;
        }
    } catch {
      if (abort.signal.aborted) failure = null;
      else if (!navigator.onLine) failure = "Tu es hors connexion. L’assistant a besoin d’Internet.";
    }

    running.current = null;
    setPartial(null);
    if (failure === null && answer.trim()) setMessages([...conversation, { role: "assistant", text: answer }]);
    else {
      // Une question sans réponse complète sort de la conversation et revient dans le champ.
      setMessages(messages);
      setDraft((typed) => (typed.trim() ? `${text}\n\n${typed}` : text));
      setError(failure);
    }
  }

  return {
    messages,
    draft,
    setDraft,
    partial,
    error,
    ask,
    stop: () => running.current?.abort(),
    clear: () => {
      setMessages([]);
      setError(null);
    },
  };
}
export type Chat = ReturnType<typeof useAssistant>;
