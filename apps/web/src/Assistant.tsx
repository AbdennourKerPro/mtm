import { answerParts, type AssistantStatus, courseOfPath, type GestureId, gestureOf, lessonNumber, QUESTION_LIMIT, QUESTIONS_PER_CHAT } from "@mtm/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { follow } from "./router.ts";
import type { Snapshot } from "./store.ts";
import type { Chat, Shown } from "./useAssistant.ts";

/** Des questions qui partent de l'écran qu'on vient de quitter. */
const IDEAS: Record<string, string[]> = {
  "/": ["Explique-moi où j’en suis, simplement.", "Que dois-je faire en premier cette semaine ?", "Et si je mettais 100 € de plus de côté chaque mois ?", "À quoi sert chaque écran de MTM ?"],
  "/long-terme": ["Explique-moi ce geste plus simplement.", "Pourquoi mon plan est dans cet ordre ?", "Qui choisit les fonds, moi ou la plateforme ?", "Et si je mettais 100 € de plus de côté chaque mois ?"],
  "/long-terme/choix": ["Que change chacun de ces choix ?", "Puis-je changer de plateforme plus tard ?", "Et si mes dépenses augmentaient de 100 € par mois ?"],
  "/long-terme/projection": ["Comment est calculée la projection ?", "Et si je mettais 100 € de plus de côté chaque mois ?", "Et si j’avais besoin de cet argent dans 6 ans ?"],
  "/court-terme": ["Où j’en suis dans le parcours ?", "Pourquoi m’entraîner avant d’utiliser de l’argent réel ?", "Comment choisir un cours de sortie ?", "Pourquoi le gain ne compte pas pour changer de niveau ?"],
  "/cours": ["Par quel cours commencer, vu ma situation ?", "Placer ou trader : quelle différence pour moi ?", "Combien peut rapporter un placement à long terme ?", "Quels styles de trading existent ?"],
  "/comptes": ["Que faire de l’argent qui dort sur mes comptes ?", "Que se passe-t-il si je change de banque ?", "Et si je plaçais 1 000 € sur un livret dès aujourd’hui ?", "Pourquoi un de mes comptes n’apparaît pas ?"],
  "/historique": ["Que dois-je noter dans l’historique ?", "Comment importer un relevé ?", "C’est quoi le prix de revient ?"],
  "/carnet": ["Qu’est-ce qui compte le plus dans mes dernières nouvelles ?", "Un taux qui change, ça a quel effet pour moi ?", "Quels gestes m’attendent ?"],
  "/reglages": ["Quelles notifications me conseilles-tu de garder ?", "Quand MTM peut-il me prévenir ?"],
};
/** Ce qu'on se demande devant chaque geste. */
const GESTURE_IDEAS: Record<GestureId, string[]> = {
  liste: ["Où trouver le taux de mes crédits ?", "Quels crédits comptent comme chers ?"],
  rembourser: ["Pourquoi rembourser avant d’épargner ?", "Dois-je garder un peu d’épargne pendant ce temps ?"],
  droit: ["Où trouver mon revenu fiscal de référence ?", "C’est quoi, un LEP ?"],
  demander: ["Comment demander un LEP à ma banque ?", "Que devient l’argent de mon Livret A ?"],
  lep: ["Pourquoi ajouter mon LEP à la main ?", "Combien mettre sur mon LEP ?"],
  ranger: ["Pourquoi ce livret en premier ?", "LEP, Livret A, LDDS : quelle différence ?", "Pourquoi ne pas mettre ma réserve sur le PEA ?"],
  virement: ["Comment programmer un virement automatique ?", "Et si je mettais 50 € de moins par mois ?"],
  objectif: ["Pourquoi cette somme et pas une autre ?", "Quand ma réserve sera-t-elle complète ?", "Que préparer en attendant ?"],
  facon: ["Qui choisit les fonds, moi ou la plateforme ?", "Compare les frais des trois façons sur 20 ans.", "Que se passe-t-il si je change d’avis ?"],
  plateforme: ["Explique-moi le tri par frais.", "Compare les frais des deux premières plateformes sur 20 ans.", "Et si je change de plateforme plus tard ?"],
  pieces: ["Quels papiers préparer pour ma plateforme ?", "Où trouver mon numéro fiscal ?"],
  ouvrir: ["Comment ouvrir mon PEA, étape par étape ?", "Combien verser la première fois ?", "Pourquoi le compteur de cinq ans est-il important ?"],
  pea: ["Pourquoi MTM ne lit pas mon PEA tout seul ?", "Que dois-je recopier de mon PEA ?"],
  fonds: ["C’est quoi, un fonds monde ?", "Comment comparer ces fonds ?", "Qu’est-ce que je peux perdre ?"],
  versement: ["Quel jour choisir ?", "Comment programmer l’achat chez ma plateforme ?"],
  achat: ["Comment passer mon premier achat ?", "Où trouver ces chiffres sur l’avis d’opéré ?", "C’est quoi, un ordre à cours limité ?"],
  cap: ["Que faire si la Bourse baisse ?", "Où en est mon versement du mois ?", "Et si je versais 50 € de plus chaque mois ?"],
};
const COURSE_IDEAS = ["Explique-moi ce cours plus simplement.", "Donne-moi un autre exemple chiffré.", "Quel lien avec ma situation ?"];
const LESSON_IDEAS = ["Explique-moi cette leçon plus simplement.", "Donne-moi un autre exemple chiffré.", "Quel lien avec ma situation ?"];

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
  const gesture = gestureOf(chat.from);
  const ideas = lessonNumber(chat.from) > 0 ? LESSON_IDEAS : courseOfPath(chat.from) ? COURSE_IDEAS : gesture ? ["Explique-moi ce geste plus simplement.", ...GESTURE_IDEAS[gesture]] : (IDEAS[chat.from] ?? IDEAS["/"]!);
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
            <p>Claude connaît tes chiffres arrondis, tes écrans et tes leçons. Il peut aussi calculer un « et si » ou comparer des frais. Il ne choisit pas de placement à ta place et ne change rien dans MTM.</p>
            <div className="ideas">
              {ideas.map((idea) => (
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
                {m.role === "user" ? <p>{m.text}</p> : <Answer message={m} />}
              </li>
            ))}
            {busy && (
              <li className="assistant">
                <span className="who">Claude</span>
                {partial.text || partial.calculations?.length ? <Answer message={partial} /> : <p className="thinking">Claude réfléchit…</p>}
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
        {chat.cost > 0 && !busy && <p className="hint">Coût de cette conversation : {dollars(chat.cost)}, pris sur tes crédits Claude.</p>}
      </div>
      <div className="side">
        <Sent situation={status.situation} />
        <p className="hint">Claude peut se tromper. Ses réponses sont des explications générales, pas le conseil d’un professionnel agréé.</p>
      </div>
    </div>
  );
}

/** Un coût estimé : au centime près, il n'y a rien de plus à en dire. */
const dollars = (v: number) => (v < 0.01 ? "moins d’un centime de dollar" : `environ ${v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`);

/** Le texte de Claude, ses liens vers les écrans, et le détail des calculs faits par MTM. */
function Answer({ message: { text, calculations = [] } }: { message: Shown }) {
  return (
    <>
      {text && (
        <p>
          {answerParts(text).map((part, i) =>
            typeof part === "string" ? (
              part
            ) : (
              <a key={i} href={part.path} onClick={follow}>
                {part.name}
              </a>
            ),
          )}
        </p>
      )}
      {calculations.map((c) => (
        <details key={c} className="calculation">
          <summary>Calcul de MTM</summary>
          <p>{c}</p>
        </details>
      ))}
    </>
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
      <p>Ta question part telle que tu l’écris : n’y mets ni nom, ni numéro de compte. MTM y joint :</p>
      <ul>
        <li>la conversation en cours et l’écran d’où tu viens ;</li>
        <li>les textes de l’application, les mêmes pour tous : mode d’emploi, lexique, leçons, comparatifs, démarches des plateformes ;</li>
        <li>le résultat arrondi des calculs que Claude demande, à ouvrir sous sa réponse ;</li>
        <li>le résumé ci-dessous.</li>
      </ul>
      <p>
        Dans ce résumé, ton argent réel est arrondi, et tes placements et tes mouvements ne sont que des totaux. Ta simulation y figure en entier. Les nouvelles de ton
        carnet y sont sans montant ni nom de banque.
      </p>
      <p>
        Pour t’aider dans ton parcours à long terme, il contient aussi le geste où tu en es, les étapes que tu as mises de côté et leur date de retour, tes réponses, ta façon d’investir, <strong>le nom de la plateforme et du fonds que tu as choisis</strong>, ton jour de versement et où il en est ce mois-ci. Ces choix
        ne partent que lorsque tu poses une question.
      </p>
      <pre tabIndex={0}>{situation}</pre>
      <p>
        MTM n’ajoute jamais ton nom, ton e-mail, le nom de tes banques connectées et de tes comptes, ton revenu fiscal, ta phrase pour les jours de baisse ni le détail de tes opérations réelles. Anthropic conserve
        les échanges 30 jours au plus aux États-Unis, plus longtemps en cas d’abus ou d’obligation légale, et ne s’en sert pas pour entraîner ses modèles. MTM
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
