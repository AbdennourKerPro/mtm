import { actionTitle, type AdviceBundle, daysBetween, type Fact, FACTS, type JobReport, type Plan, recentChanges, type StepId } from "@mtm/core";
import { type ReactNode, useState } from "react";
import { Dialog } from "./Form.tsx";
import { day, percent, round } from "./format.ts";
import { follow } from "./router.ts";
import { refreshAdvice } from "./store.ts";

const today = () => new Date().toLocaleDateString("sv-SE");
const localDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");

export function Source({ url, readOn }: { url: string; readOn: string }) {
  return (
    <small>
      Source :{" "}
      <a href={url} target="_blank" rel="noreferrer">
        {new URL(url).hostname.replace(/^www\./, "")}
      </a>
      , lue le {day(readOn)}
    </small>
  );
}

const shown = (f: Fact, value: number) => (FACTS[f.id].unit === "%" ? percent(value) : round(value));

export function Changes({ bundle }: { bundle: AdviceBundle | null }) {
  if (!bundle) return null;
  const items: { key: string; date: string; title: string; text: string; source: string; readOn: string }[] = [
    ...recentChanges(bundle.facts, today()).map((f) => ({
      key: f.id,
      date: `Depuis le ${day(f.changedOn)}`,
      title: `${FACTS[f.id].name} : ${shown(f, f.value)}, au lieu de ${shown(f, f.previous)}`,
      text: "MTM utilise déjà cette valeur dans tes calculs.",
      source: f.source,
      readOn: f.readOn,
    })),
    ...(bundle.advice?.changes ?? []).map(({ news, forYou }) => ({
      key: news.id,
      date: news.day ? `Le ${day(news.day)}` : `Relevé le ${day(news.readOn)}`,
      title: news.title,
      text: forYou,
      source: news.source,
      readOn: news.readOn,
    })),
  ].slice(0, 3);
  if (items.length === 0) return null;
  return (
    <section className="changes">
      <h2>Ce qui a changé</h2>
      <ul>
        {items.map((i) => (
          <li key={i.key}>
            <p className="date">{i.date}</p>
            <h3>{i.title}</h3>
            <p>{i.text}</p>
            <Source url={i.source} readOn={i.readOn} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GuideBlock({ advice, step, title, askAbout }: { advice: AdviceBundle["advice"]; step: StepId; title: string; askAbout: (question: string) => void }) {
  const guide = advice?.guides.find((g) => g.step === step);
  if (!advice || !guide) return null;
  return (
    <section className="guide-ai">
      <h3>Comment faire, concrètement</h3>
      <ol>
        {guide.how.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ol>
      {guide.watch && <p>À surveiller : {guide.watch}</p>}
      <p className="hint">Rédigé par Claude le {day(localDay(advice.writtenAt))}.</p>
      <button type="button" className="link" onClick={() => askAbout(`J’ai une question sur l’étape « ${title} » : `)}>
        Poser une question sur cette étape
      </button>
    </section>
  );
}

/** L'action rédigée pour l'étape ou le niveau où l'on est encore, avec son montant calculé. */
export function actionOf(bundle: AdviceBundle | null, lane: "long" | "court", now: StepId | null | number, plan: Plan | null): { title: string; why: string } | null {
  const advice = bundle?.advice;
  if (!advice || (lane === "long" ? advice.forStep : advice.forLevel) !== now) return null;
  const action = advice[lane];
  const title = action && (action.amount === null ? action.title : plan && actionTitle(action, plan, round));
  return title ? { title, why: action.why } : null;
}

export function Review({ bundle, askAbout }: { bundle: AdviceBundle | null; askAbout: (question: string) => void }) {
  const advice = bundle?.advice;
  if (!advice?.review) return null;
  return (
    <section className="review">
      <h2>Bilan de la semaine</h2>
      <dl>
        <dt>Ce que tu as bien fait</dt>
        <dd>{advice.review.good}</dd>
        <dt>À corriger</dt>
        <dd>{advice.review.fix}</dd>
        <dt>À travailler cette semaine</dt>
        <dd>{advice.review.next}</dd>
      </dl>
      <div className="hint byline">
        <span>Rédigé par Claude le {day(localDay(advice.writtenAt))}, à partir de ton journal fictif.</span>
        <button type="button" className="link" onClick={() => askAbout("J’ai une question sur mon bilan de la semaine : ")}>
          Poser une question
        </button>
      </div>
    </section>
  );
}

const NAMES: Record<JobReport["kind"], string> = { reperes: "Repères et nouveautés", conseils: "Conseils de la semaine", lecons: "Leçons", comparatifs: "Tarifs des plateformes et des fonds" };
const STATES: Record<JobReport["state"], string> = {
  attente: "En attente d’envoi",
  envoi: "Envoi en cours",
  envoyé: "Claude y travaille",
  fait: "Prêt",
  échec: "Échec après trois essais",
};
const moment = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });

/** Qui a écrit les conseils, quand, avec quoi. Dit aussi pourquoi il n'y en a pas. */
export function AdviceByline({ bundle }: { bundle: AdviceBundle | null }) {
  const [open, setOpen] = useState<"sent" | "state" | null>(null);
  if (!bundle) return <p className="hint">MTM applique des règles générales à tes chiffres. Ce n’est pas le conseil d’un professionnel agréé.</p>;
  const { advice, jobs, configured } = bundle;
  const failed = jobs.find((j) => (j.kind === "reperes" || j.kind === "conseils") && j.state === "échec");
  let text: ReactNode;
  if (advice) {
    const written = localDay(advice.writtenAt);
    text = `Conseils rédigés par Claude le ${day(written)}, à partir de tes chiffres arrondis et de sources publiques.${daysBetween(written, today()) > 14 ? " Ils ont plus de deux semaines : prends-les avec recul." : ""}`;
  } else if (!configured) text = "Il manque la clé de Claude : MTM affiche ses textes calculés, sans conseils rédigés pour toi.";
  else if (failed) text = "Claude n’a pas pu rédiger tes conseils. MTM affiche ses textes calculés en attendant.";
  else text = "Claude prépare tes premiers conseils. Ils arrivent en général en moins de deux heures.";
  return (
    <div className="hint byline">
      <span>{text} Ce n’est pas le conseil d’un professionnel agréé.</span>
      {bundle.sent && (
        <button type="button" className="link" onClick={() => setOpen("sent")}>
          Voir ce qui a été envoyé
        </button>
      )}
      <button type="button" className="link" onClick={() => setOpen("state")}>
        État des conseils
      </button>
      <a href="/assistant" onClick={follow}>
        Poser une question
      </a>
      {open === "sent" && (
        <Dialog title="Ce qui a été envoyé à Claude" onClose={() => setOpen(null)}>
          <div className="sent">
            <p>Voici le texte exact. Ton argent réel y est arrondi à la dizaine d’euros, ta simulation y figure en entier. MTM n’y met ni ton nom, ni tes banques, ni ton revenu fiscal.</p>
            <pre tabIndex={0}>{bundle.sent}</pre>
            <p>Les recherches sur Internet se font à part, sans aucune de ces données. Anthropic conserve les échanges 30 jours au plus, sauf abus ou obligation légale.</p>
          </div>
        </Dialog>
      )}
      {open === "state" && <State bundle={bundle} onClose={() => setOpen(null)} />}
    </div>
  );
}

function State({ bundle, onClose }: { bundle: AdviceBundle; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (v: number) => v.toLocaleString("fr-FR");
  return (
    <Dialog title="État des conseils" onClose={onClose}>
      {bundle.jobs.length === 0 ? (
        <p>{bundle.configured ? "Aucune demande pour l’instant. MTM vérifie toutes les demi-heures ce qu’il faut préparer." : "Ajoute la clé de Claude dans Cloudflare, sous le nom ANTHROPIC_API_KEY, pour recevoir des conseils."}</p>
      ) : (
        <dl>
          {bundle.jobs.map((j) => (
            <div key={j.kind}>
              <dt>{NAMES[j.kind]}</dt>
              <dd>
                {STATES[j.state]}, {moment.format(new Date(j.updatedAt))}
                {j.error && <small>{j.error}</small>}
                {j.usage && (
                  <small>
                    {n(j.usage.input)} jetons lus, {n(j.usage.output)} écrits, {n(j.usage.searches)} recherches
                  </small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {error && <p role="alert">{error}</p>}
      {bundle.configured && (
        <div className="actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void refreshAdvice().then((refused) => {
                setError(refused);
                setBusy(false);
              });
            }}
          >
            Demander de nouveaux conseils
          </button>
        </div>
      )}
    </Dialog>
  );
}
