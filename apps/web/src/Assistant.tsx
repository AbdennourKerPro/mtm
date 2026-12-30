import { type AssistantStatus, QUESTION_LIMIT, QUESTIONS_PER_CHAT } from "@mtm/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Snapshot } from "./store.ts";
import type { Chat } from "./useAssistant.ts";

const IDEAS = ["Explique-moi où j’en suis, simplement.", "Pourquoi garder une réserve avant d’investir ?", "Que fait-on de l’argent qui dort sur un compte courant ?", "C’est quoi un ETF, et qu’est-ce que je risque ?"];

/** Relu après chaque synchronisation : le résumé montré est celui que le serveur enverrait maintenant. */
function useStatus(sync: string) {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (sync === "en cours") return;
    let current = true;
    fetch("/api/assistant", { redirect: "manual" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Réponse ${res.status}`);
        const next = (await res.json()) as AssistantStatus;
        if (!current) return;
        setStatus(next);
        setFailed(false);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [sync]);
  return { status, failed };
}

export function Assistant({ store, chat }: { store: Snapshot; chat: Chat }) {
  const { status, failed } = useStatus(store.sync);
  const { messages, draft, partial, error } = chat;
  const busy = partial !== null;
  const full = messages.length >= QUESTIONS_PER_CHAT * 2;
  const last = useRef<HTMLLIElement>(null);
  // La question posée remonte en haut de l'écran, la réponse s'écrit dessous sans faire défiler la page.
  useEffect(() => {
    if (busy) last.current?.scrollIntoView({ block: "start" });
  }, [busy]);

  if (!status)
    return failed ? (
      <section className="empty">
        <h2>L’assistant est injoignable</h2>
        <p>Il a besoin d’Internet et d’une session ouverte. Tes autres écrans restent disponibles.</p>
      </section>
    ) : null;

  if (!status.configured)
    return (
      <div className="layout">
        <section className="empty">
          <h2>Il manque la clé de Claude</h2>
          <p>L’assistant explique tes chiffres et répond à tes questions avec Claude, le modèle d’Anthropic. Pour l’activer :</p>
          <ol className="guide">
            <li>
              Crée une clé API sur{" "}
              <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
                platform.claude.com
              </a>
              , dans ton organisation personnelle.
            </li>
            <li>
              Dans Cloudflare, ouvre Workers &amp; Pages, mtm, Settings, Variables and Secrets, et ajoute-la comme secret nommé <code>ANTHROPIC_API_KEY</code>.
            </li>
            <li>Recharge cet écran.</li>
          </ol>
        </section>
        <div className="side">
          <Sent situation={status.situation} />
        </div>
      </div>
    );

  return (
    <div className="layout">
      <div className="chat">
        {messages.length === 0 ? (
          <section className="empty">
            <h2>Pose ta question, même la plus simple</h2>
            <p>Claude explique tes chiffres et les mots de la finance. Il ne choisit pas de placement à ta place et ne passe aucun ordre.</p>
            <div className="ideas">
              {IDEAS.map((idea) => (
                <button key={idea} type="button" className="quiet" onClick={() => void chat.ask(idea)}>
                  {idea}
                </button>
              ))}
            </div>
          </section>
        ) : (
          <ol className="thread" aria-label="Conversation">
            {messages.map((m, i) => (
              <li key={i} className={m.role} ref={i === messages.length - 1 ? last : undefined}>
                <span className="who">{m.role === "user" ? "Toi" : "Claude"}</span>
                <p>{m.text}</p>
              </li>
            ))}
            {busy && (
              <li className="assistant">
                <span className="who">Claude</span>
                <p>{partial || <span className="thinking">Claude réfléchit…</span>}</p>
              </li>
            )}
          </ol>
        )}
        <p className="visually-hidden" role="status">
          {busy ? "Claude prépare sa réponse." : messages.length > 0 && !error ? "Réponse terminée." : ""}
        </p>

        {full ? (
          <p>Cette conversation est arrivée à sa limite. Commences-en une nouvelle pour continuer.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void chat.ask(draft);
            }}
          >
            <label className="field">
              <span>Ta question</span>
              <textarea
                rows={3}
                maxLength={QUESTION_LIMIT}
                value={draft}
                onChange={(e) => chat.setDraft(e.target.value)}
                onKeyDown={(e) => {
                  // Au clavier d'un ordinateur, Entrée envoie. Sur un téléphone, elle va à la ligne.
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || matchMedia("(pointer: coarse)").matches) return;
                  e.preventDefault();
                  void chat.ask(draft);
                }}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              {busy ? (
                <button type="button" onClick={chat.stop}>
                  Arrêter
                </button>
              ) : (
                <button type="submit" disabled={!draft.trim()}>
                  Envoyer
                </button>
              )}
            </div>
          </form>
        )}
        {messages.length > 0 && !busy && (
          <div className="actions">
            <button type="button" className="quiet" onClick={chat.clear}>
              Nouvelle conversation
            </button>
          </div>
        )}
      </div>
      <div className="side">
        <Sent situation={status.situation} />
        <p className="hint">Claude peut se tromper. Ses réponses sont des explications générales, pas le conseil d’un professionnel agréé.</p>
      </div>
    </div>
  );
}

const wide = matchMedia("(min-width: 70rem)");
const onWide = (cb: () => void) => {
  wide.addEventListener("change", cb);
  return () => wide.removeEventListener("change", cb);
};

/** Toujours visible à côté de la conversation sur ordinateur, replié sur téléphone. */
function Sent({ situation }: { situation: string }) {
  const beside = useSyncExternalStore(onWide, () => wide.matches);
  const content = (
    <>
      <p>
        Ta question part telle que tu l’écris : n’y mets ni nom, ni numéro de compte. MTM y joint la conversation en cours et ce résumé. Ton argent
        réel y est arrondi à la dizaine d’euros, ta simulation y figure en entier. Tes placements y figurent par leur total, au prix d’achat et à la valeur du jour, sans le nom des titres. De
        tes mouvements, il n’y a que des totaux par mois :
      </p>
      <pre tabIndex={0}>{situation}</pre>
      <p>
        MTM n’ajoute jamais ton nom, ton e-mail, le nom de tes banques et de tes comptes, ton revenu fiscal ni le détail de tes opérations réelles. Anthropic conserve
        les échanges 30 jours aux États-Unis, plus longtemps en cas d’abus ou d’obligation légale, et ne s’en sert pas pour entraîner ses modèles. MTM
        n’enregistre pas la conversation : elle disparaît quand tu fermes l’application.
      </p>
    </>
  );
  return beside ? (
    <section className="sent">
      <h2>Ce qui est envoyé à Claude</h2>
      {content}
    </section>
  ) : (
    <details>
      <summary>Ce qui est envoyé à Claude</summary>
      <div className="sent">{content}</div>
    </details>
  );
}
