import { ACTIVE, closeOn, isOpen, isWaiting, type Journey, lessonPassed, LESSONS, LEVELS, loweredExit, type Trade, tradeResult, securityName } from "@mtm/core";
import { Decimal } from "decimal.js";
import { useState } from "react";
import { CourseLink } from "./Courses.tsx";
import { actionOf, Review } from "./Advice.tsx";
import { Dialog } from "./Form.tsx";
import { day, gain, percent, price, round, roundGain } from "./format.ts";
import { activeStep, levelTrail, useJourney } from "./journey.ts";
import { useSimulationSeen } from "./Log.tsx";
import { Term } from "./Lexicon.tsx";
import { OrderForm, RULE_TEXT, TradeDialog } from "./OrderForm.tsx";
import { PaperChart } from "./PaperChart.tsx";
import { follow, go } from "./router.ts";
import { saveProgress, type Snapshot } from "./store.ts";
import { Trail } from "./Trail.tsx";
import { usePlan } from "./usePlan.ts";

const ABOUT = [
  "Huit leçons courtes, chacune suivie de quelques questions.",
  `Tu passes des ordres avec ${round(ACTIVE.paperCash)} fictifs, sur les vrais cours de la Bourse de Paris.`,
  "Argent réel, au plus 1 % de ce que tu as placé à long terme.",
  "Au plus 2,5 %, après trois mois à respecter tes règles.",
  "Au plus 5 %. C’est la limite, même quand tout va bien.",
];
const today = () => new Date().toLocaleDateString("sv-SE");
export const lessonPath = (n: number) => `/court-terme/lecon/${n}`;

export function Active({ store, askAbout }: { store: Snapshot; askAbout: (question: string) => void }) {
  const journey = useJourney(store);
  return journey.status.level === 0 ? <Entry /> : <Path store={store} journey={journey} askAbout={askAbout} />;
}

function Entry() {
  return (
    <div className="layout">
      <section className="empty">
        <h2>Apprends à investir activement, sans risquer ton argent</h2>
        <p>
          Acheter et vendre des actions sur quelques semaines ou quelques mois, ça s’apprend. Tu commences par les bases, puis tu t’entraînes avec de l’argent
          fictif. L’argent réel vient bien après, par petites sommes, et seulement quand ta réserve est prête.
        </p>
        <Warning />
        <div className="actions">
          <button type="button" onClick={() => void saveProgress({ startedOn: today(), lessons: {} })}>
            Commencer par les bases
          </button>
        </div>
        <CourseLink id="styles" />
      </section>
      <section className="gates">
        <h2>Les cinq niveaux</h2>
        <ol>
          {LEVELS.map((name, i) => (
            <li key={name}>
              <span>
                <strong>{name}</strong>
                <br />
                <small>{ABOUT[i]}</small>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function Path({ store, journey, askAbout }: { store: Snapshot; journey: Journey; askAbout: (question: string) => void }) {
  const [open, setOpen] = useState<"ordre" | "réel" | null>(null);
  useSimulationSeen(store);
  const plan = usePlan(store)?.plan ?? null;
  const { status, paper } = journey;
  const market = store.advice?.market;
  const step = activeStep(store, journey);
  const advised = step.action === "ordre" ? actionOf(store.advice, status.level, plan) : null;
  const progress = store.progress!;
  const missingKey = paper !== null && market?.configured === false;

  const act = () => {
    if (step.action === "leçon") go(lessonPath(LESSONS.findIndex((_, i) => !lessonPassed(progress, i + 1)) + 1));
    else if (step.action === "simuler") void saveProgress({ ...progress, simulationOn: today() });
    else if (step.action === "ordre" || step.action === "réel") setOpen(step.action);
  };

  return (
    <>
      <section className="beacon">
        <Trail {...levelTrail(status.level)} />
        <div className="beacon-text">
          <h2>{missingKey ? "Ajoute la clé des cours de Bourse" : (advised?.title ?? step.title)}</h2>
          <p>{missingKey ? "La simulation utilise les vrais cours de Paris, lus chez EODHD. Il te faut un compte gratuit et sa clé." : (advised?.why ?? step.text)}</p>
        </div>
        {!missingKey && (
          <button type="button" onClick={act}>
            {step.button}
          </button>
        )}
      </section>
      <div className="layout">
        <div className="side">
          {missingKey && <KeyGuide />}
          {paper && !missingKey && <Portfolio store={store} journey={journey} />}
          <Review bundle={store.advice} askAbout={askAbout} />
          {paper && <Journal trades={store.trades} />}
          {!paper && <Lessons store={store} />}
        </div>
        <div className="side">
          <section className="gates">
            <h2>{status.level === 1 ? "Avant la simulation" : status.level === 2 ? "Avant l’argent réel" : "Tes conditions"}</h2>
            <ul>
              {status.gates.map((g) => (
                <li key={g.text} className={g.done ? "ok" : undefined}>
                  <span>
                    {g.text}
                    <span className="visually-hidden">{g.done ? ", fait" : ", pas encore"}</span>
                  </span>
                  {g.detail && <small>{g.detail}</small>}
                </li>
              ))}
            </ul>
            <p className="hint">
              {status.level === 1
                ? "La simulation s’ouvre quand les huit quiz sont réussis."
                : status.level === 2
                  ? "Ensuite, tes premières mises réelles seront plafonnées à 1 % de ce que tu as placé à long terme. Le gain ne compte pas : sur quelques semaines, il tient surtout à la chance."
                  : `Ton plafond actuel est de ${round(status.cap)}.`}
            </p>
          </section>
          {paper && <Lessons store={store} />}
          <Rules />
        </div>
      </div>
      {open === "ordre" && paper && <OrderForm paper={paper} trades={store.trades} onClose={() => setOpen(null)} />}
      {open === "réel" && (
        <Dialog title="Passer aux petites mises" onClose={() => setOpen(null)}>
          <p>
            À partir de maintenant, MTM te fixe un plafond en argent réel : 1 % de ce que tu as placé à long terme{plan ? `, soit environ ${round(plan.shortTermCap / 5)}` : ""}. Tu passes tes ordres
            toi-même chez ton courtier, puis tu les notes dans un compte de la poche court terme.
          </p>
          <Warning />
          <p>Si cette poche perd un quart de tes versements, MTM te ramène quatre semaines à la simulation.</p>
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                void saveProgress({ ...progress, realOn: today() });
                setOpen(null);
              }}
            >
              Passer aux petites mises
            </button>
            <button type="button" className="quiet" onClick={() => setOpen(null)}>
              Rester en simulation
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

const KeyGuide = () => (
  <section className="empty">
    <h2>Activer les cours</h2>
    <ol className="guide">
      <li>
        Crée un compte gratuit sur{" "}
        <a href="https://eodhd.com/register" target="_blank" rel="noreferrer">
          eodhd.com
        </a>{" "}
        et copie ta clé, nommée API token.
      </li>
      <li>
        Dans Cloudflare, ouvre Workers &amp; Pages, mtm, Settings, Variables and Secrets, et ajoute-la comme secret nommé <code>EODHD_API_KEY</code>.
      </li>
      <li>Recharge cet écran. Le premier cours arrive en moins d’une heure.</li>
    </ol>
  </section>
);

function Portfolio({ store, journey }: { store: Snapshot; journey: Journey }) {
  const [managed, setManaged] = useState<string | null>(null);
  const paper = journey.paper!;
  const market = store.advice?.market;
  const live = store.trades.filter((t) => isOpen(t) || isWaiting(t));
  const trade = live.find((t) => t.order.id === managed);
  const start = store.progress!.simulationOn!;
  return (
    <section className="money">
      <h2>Portefeuille fictif</h2>
      <p className="figure">{round(paper.value)}</p>
      <p className="hint">
        {roundGain(paper.value - ACTIVE.paperCash)} depuis le {day(start)}.
        {paper.reference !== null && ` La même somme sur un fonds monde : ${roundGain(paper.reference - ACTIVE.paperCash)}.`}
      </p>
      {paper.days.length > 1 ? <PaperChart days={paper.days} /> : <p className="hint">La courbe se dessinera après la prochaine séance de Bourse.</p>}
      <ul className="lines">
        {live.map((t) => {
          const { order, fill } = t;
          const last = closeOn(market?.closes ?? {}, order.asset, "9999") ?? fill?.bought?.price;
          return (
            <li key={order.id} className={fill ? "dot-court" : "dot-paper"}>
              <span className="name">
                <button type="button" onClick={() => setManaged(order.id)}>
                  {securityName(order.asset)}
                </button>
                <small>
                  {order.quantity.toLocaleString("fr-FR")} titres,{" "}
                  {order.sale ? "vente à la prochaine clôture" : fill ? `sortie prévue sous ${price(order.exits.at(-1)!.price)}` : order.kind === "limite" ? `ordre en attente à ${price(order.limit!)}` : "achat à la prochaine clôture"}
                </small>
              </span>
              <strong>{fill && last !== undefined ? round(order.quantity * last) : "En attente"}</strong>
            </li>
          );
        })}
        <li className="dot-reserve">
          <span>Liquidités fictives</span>
          <strong>{round(paper.cash)}</strong>
        </li>
      </ul>
      {market?.error && <p className="issue">Derniers cours non lus : {market.error}.</p>}
      <p className="hint">
        {paper.lastDay && `Cours de clôture du ${day(paper.lastDay)}. `}Un ordre passe au cours de clôture suivant, avec {round(ACTIVE.fee)} de frais simulés et sans dividendes. Dans la réalité, le
        résultat serait un peu différent, souvent un peu moins bon.
      </p>
      {trade && <TradeDialog key={trade.order.id} trade={trade} onClose={() => setManaged(null)} />}
    </section>
  );
}

const outcome = (t: Trade) => {
  if (t.order.cancelled && !t.fill) return "Annulé";
  if (t.fill?.state === "expiré") return "Expiré sans être exécuté";
  if (t.fill?.state === "refusé") return "Refusé : pas assez de liquidités fictives";
  return t.fill?.sold ? (t.fill.sold.by === "sortie" ? `Cours de sortie touché le ${day(t.fill.sold.day)}` : `Vendu le ${day(t.fill.sold.day)}`) : "";
};

const RECENT = 5;
const endOf = (t: Trade) => t.fill?.sold?.day ?? t.order.placedAt.slice(0, 10);

function PastOrder({ trade: { order, fill }, trade }: { trade: Trade }) {
  const result = tradeResult(trade);
  return (
    <li>
      <p className="date">{outcome(trade)}</p>
      <h3>
        {securityName(order.asset)}
        {result !== null && ` : ${gain(new Decimal(result))}`}
      </h3>
      <p>{order.why}</p>
      {order.sale && fill?.sold?.by === "vente" && <p>Vente : {order.sale.why}</p>}
      {fill?.bought && fill.sold && (
        <small>
          {order.quantity.toLocaleString("fr-FR")} titres, {price(fill.bought.price)} puis {price(fill.sold.price)}
        </small>
      )}
      {order.broken.map((b) => (
        <small key={b} className="issue">
          {RULE_TEXT[b]}
        </small>
      ))}
      {loweredExit(order) && <small className="issue">Tu as abaissé ton cours de sortie en route.</small>}
    </li>
  );
}

function Journal({ trades }: { trades: Trade[] }) {
  const past = trades.filter((t) => !isOpen(t) && !isWaiting(t)).sort((a, b) => endOf(b).localeCompare(endOf(a)));
  if (past.length === 0) return null;
  const list = (items: Trade[]) => (
    <ol>
      {items.map((t) => (
        <PastOrder key={t.order.id} trade={t} />
      ))}
    </ol>
  );
  return (
    <section className="log">
      <h2>Journal</h2>
      {list(past.slice(0, RECENT))}
      {past.length > RECENT && (
        <details>
          <summary>Voir les ordres plus anciens ({past.length - RECENT})</summary>
          {list(past.slice(RECENT))}
        </details>
      )}
    </section>
  );
}

const Lessons = ({ store }: { store: Snapshot }) => (
  <section className="lessons">
    <h2>Leçons</h2>
    <CourseLink id="styles" />
    <ol>
      {LESSONS.map((title, i) => {
        const done = lessonPassed(store.progress, i + 1);
        return (
          <li key={title} className={done ? "ok" : undefined}>
            <span>
              <a href={lessonPath(i + 1)} onClick={follow}>
                {title}
              </a>
              <span className="visually-hidden">{done ? ", réussie" : ", à faire"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  </section>
);

const Rules = () => (
  <details>
    <summary>Tes règles</summary>
    <ul className="rules">
      <li>Une raison écrite et un cours de sortie, avant chaque achat.</li>
      <li>Au plus {percent(ACTIVE.maxLoss * 100)} du portefeuille perdu si le cours de sortie est touché.</li>
      <li>Au plus {percent(ACTIVE.maxWeight * 100)} du portefeuille sur un titre.</li>
      <li>Un cours de sortie ne descend jamais.</li>
      <li>Jamais d’effet de levier, de vente à découvert ni de produits dérivés.</li>
    </ul>
  </details>
);

export const Warning = () => (
  <p className="hint">
    La plupart des particuliers y perdent de l’argent. Sur quatre ans, 89 % de ceux suivis par l’Autorité des marchés financiers ont perdu en{" "}
    <Term word="Trading">trading</Term> sur les devises et les contrats à effet de levier, 10 887 € en moyenne (2009 à 2013,{" "}
    <a href="https://www.moneyvox.fr/bourse/actualites/47908/cfd-forex-10.000-euros-de-perte-moyenne-pour-les-boursicoteurs-francais" target="_blank" rel="noreferrer">
      MoneyVox
    </a>
    ). C’est pour ça que MTM exclut ces produits et plafonne ce que tu peux risquer.
  </p>
);
