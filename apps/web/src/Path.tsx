import { type Choices, GESTURE_COURSES, type GestureId, gestureOf, gesturePath, gestureText, isTick, type Path, type PathStep, placeOf, PLATFORM_NAMES, rulesAreStale, savingsLadder, type StepId } from "@mtm/core";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { AccountForm } from "./AccountForm.tsx";
import { GestureGuide } from "./Advice.tsx";
import { MyChoices } from "./Choices.tsx";
import { CourseLink } from "./Courses.tsx";
import { FundChoice, OpeningDate, PaymentDay, PlatformChoice, WayChoice } from "./Decide.tsx";
import { BuyDialog, PeaState, PlatformHelp } from "./Follow.tsx";
import { day, glued, round } from "./format.ts";
import { Lexicon, Term } from "./Lexicon.tsx";
import { ProfileForm } from "./ProfileForm.tsx";
import { Future, Split } from "./Projection.tsx";
import { FallPlan, MonthSection, YearSection } from "./Rhythm.tsx";
import { follow } from "./router.ts";
import { LadderList } from "./Savings.tsx";
import { saveChoices, saveProfile, type Snapshot } from "./store.ts";
import { AsideButton, Paused, Resume, untilText } from "./Aside.tsx";
import { gestureTrail, Trail } from "./Trail.tsx";
import { type PlanView, usePlan } from "./usePlan.ts";

const VIEWS = [
  { path: "/long-terme", name: "Parcours" },
  { path: "/long-terme/choix", name: "Mes choix" },
  { path: "/long-terme/projection", name: "Projection" },
] as const;

export function LongTerm({ store, path, banks, askAbout }: { store: Snapshot; path: string; banks: string[]; askAbout: (question: string) => void }) {
  const [open, setOpen] = useState(false);
  const view = usePlan(store);
  if (!view)
    return (
      <>
        <section className="empty">
          <h2>Par où commencer, avec tes chiffres</h2>
          <p>Réponds à quelques questions. MTM calcule la réserve qu’il te faut, ce que tu peux investir chaque mois et dans quel ordre avancer.</p>
          <div className="actions">
            <button type="button" onClick={() => setOpen(true)}>
              Décrire ma situation
            </button>
          </div>
          <p className="hint">Tes réponses restent dans ta base privée et sur tes appareils.</p>
        </section>
        <Lexicon />
        {open && <ProfileForm profile={store.profile} onClose={() => setOpen(false)} />}
      </>
    );
  const stale = rulesAreStale(store.rules, new Date().toLocaleDateString("sv-SE"));
  const shown = VIEWS.find((v) => v.path === path) ?? VIEWS[0];
  return (
    <>
      <div className="tabs" role="navigation" aria-label="Vues du long terme">
        {VIEWS.map((v) => (
          <a key={v.path} href={v.path} onClick={follow} aria-current={v === shown ? (v.path === path ? "page" : "true") : undefined}>
            {v.name}
          </a>
        ))}
      </div>
      {shown.path === "/long-terme/choix" ? (
        <MyChoices view={view} store={store} />
      ) : shown.path === "/long-terme/projection" ? (
        <div className="outlook">
          <Future store={store} />
          <Split view={view} />
          <Lexicon />
        </div>
      ) : (
        <Journey view={view} store={store} banks={banks} asked={gestureOf(path)} askAbout={askAbout} />
      )}
      <p className="hint">
        MTM applique des règles générales à tes chiffres, ce n’est pas un conseil personnalisé d’un professionnel agréé. Taux relevés le {day(store.rules.checkedOn)}.
        {stale && " Ils ont pu changer depuis : vérifie-les."}
      </p>
    </>
  );
}

function Journey({ view, store, banks, asked, askAbout }: { view: PlanView; store: Snapshot; banks: string[]; asked: GestureId | null; askAbout: (question: string) => void }) {
  const { path } = view;
  const known = asked !== null && path.steps.some((s) => s.gestures.some((g) => g.id === asked));
  const shown = known ? asked : (path.current?.gesture ?? null);
  // Quand un geste est franchi, le suivant prend sa place : on y ramène l'œil et le lecteur d'écran.
  const heading = useRef<HTMLHeadingElement>(null);
  const before = useRef(shown);
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [shown]);
  return (
    <div className="layout guided">
      <div className="side">{shown ? <GestureScreen key={shown} id={shown} heading={heading} view={view} store={store} banks={banks} askAbout={askAbout} /> : path.steps.some((s) => s.state === "de côté") ? <Paused view={view} /> : <AllDone />}</div>
      <section className="journey">
        <h2>Ton parcours</h2>
        <ol className="steps">
          {path.steps.map((s, i) => (
            <StepLine key={s.id} step={s} index={i} view={view} shown={shown} />
          ))}
        </ol>
      </section>
    </div>
  );
}

const AllDone = () => (
  <section className="beacon today">
    <h2>Ta réserve est complète</h2>
    <p>Tu auras besoin de ton argent dans moins de cinq ans : garde-le sur des livrets, sans risque de perte. Si ton projet change, mets ta situation à jour dans « Mes choix ».</p>
  </section>
);

export const stepTitle = ({ plan }: PlanView, id: StepId): string =>
  ({
    dettes: "Rembourse tes crédits chers",
    lep: plan.lep === "éligible" ? "Ouvre un LEP" : "Vérifie si tu as droit au LEP",
    reserve: `Mets ${round(plan.cushionTarget)} de côté`,
    pea: "Ouvre ton PEA",
    investir: plan.monthlyEquity > 0 ? `Investis ${round(plan.monthlyEquity)} par mois` : "Investis chaque mois",
  })[id];

function StepLine({ step, index, view, shown }: { step: PathStep; index: number; view: PlanView; shown: GestureId | null }) {
  const { path, context } = view;
  const current = path.current?.step === step.id;
  const at = path.steps.findIndex((s) => s.id === path.current?.step);
  const position = step.gestures.findIndex((g) => g.id === path.current?.gesture) + 1;
  return (
    <li className={[step.state === "fait" && !current ? "done" : current ? "now" : step.state === "de côté" ? "aside" : "", index < at || (at < 0 && step.state === "fait") ? "walked" : ""].join(" ").trim() || undefined}>
      <details open={step.gestures.some((g) => g.id === shown)}>
        <summary>
          <div>
            <h3>{stepTitle(view, step.id)}</h3>
            <span className="state">{current ? `Geste ${position} sur ${step.gestures.length}` : step.state === "fait" ? "Fait" : step.state === "de côté" ? `De côté ${untilText(view.choices, step.id)}` : "Ensuite"}</span>
          </div>
        </summary>
        <ol className="gestures">
          {step.gestures.map((g) => (
            <li key={g.id} className={g.done ? "ok" : undefined}>
              <a href={g.id === path.current?.gesture ? "/long-terme" : gesturePath(g.id)} onClick={follow} aria-current={g.id === shown ? "true" : undefined}>
                {gestureText(g.id, context, round).title}
              </a>
              {(g.done || g.id === path.current?.gesture) && <small>{g.seen ? "Vu par MTM" : g.done ? "Fait" : "Maintenant"}</small>}
            </li>
          ))}
        </ol>
        {step.state === "de côté" && !step.gestures.some((g) => g.id === shown) && <Resume view={view} id={step.id} />}
      </details>
    </li>
  );
}

const TICK_LABELS = { liste: "C’est fait", demander: "Je l’ai demandé", ranger: "J’ai compris", virement: "C’est programmé", pieces: "Mes papiers sont prêts" } as const;

function GestureScreen({ id, heading, view, store, banks, askAbout }: { id: GestureId; heading: RefObject<HTMLHeadingElement | null>; view: PlanView; store: Snapshot; banks: string[]; askAbout: (question: string) => void }) {
  const { path, context, choices } = view;
  const { title, text } = gestureText(id, context, round);
  const step = path.steps.find((s) => s.gestures.some((g) => g.id === id))!;
  const gesture = step.gestures.find((g) => g.id === id)!;
  const current = path.current?.gesture === id;
  return (
    <>
      <section className="beacon today">
        <p className="day">
          {placeOf(path, id)}
          {gesture.done && (gesture.seen ? ", vu par MTM" : ", fait")}
          {step.state === "de côté" && `, de côté ${untilText(choices, step.id)}`}
        </p>
        <h2 ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <p>{glued(text)}</p>
        {id === "objectif" && <progress value={Math.min(Math.max(0, view.reserves.savings), view.plan.cushionTarget)} max={view.plan.cushionTarget || 1} aria-label="Réserve constituée" />}
        <Actions id={id} done={gesture.done} seen={gesture.seen} view={view} store={store} />
        {step.state === "de côté" ? <Resume view={view} id={step.id} /> : step.state === "maintenant" && <AsideButton view={view} store={store} id={step.id} />}
        <Trail {...gestureTrail(step, id)} />
      </section>
      {!current && path.current && (
        <p>
          <a href="/long-terme" onClick={follow}>
            Revenir au geste en cours
          </a>
        </p>
      )}
      <Detail id={id} view={view} store={store} banks={banks} choices={choices} />
      <GestureGuide advice={store.advice?.advice ?? null} id={id} />
      {id === "objectif" && current && path.ahead.length > 0 && <Ahead view={view} path={path} />}
      {GESTURE_COURSES[id] && <CourseLink id={GESTURE_COURSES[id]} />}
      <button type="button" className="link" onClick={() => askAbout(`J’ai une question sur le geste « ${title} » : `)}>
        Une question sur ce geste ?
      </button>
    </>
  );
}

/** Le bouton qui fait le geste, ou qui dit qu'il est fait. Les choix ont leurs boutons plus bas. */
function Actions({ id, done, seen, view, store }: { id: GestureId; done: boolean; seen: boolean; view: PlanView; store: Snapshot }): ReactNode {
  const { choices } = view;
  const [open, setOpen] = useState(false);
  const button = (label: string, onClick: () => void, className?: string) => (
    <button type="button" className={className} onClick={onClick}>
      {label}
    </button>
  );
  const close = () => setOpen(false);
  if (isTick(id)) {
    const ticked = choices.done.includes(id);
    if (done && !ticked) return null;
    const toggle = () => void saveChoices({ ...choices, done: ticked ? choices.done.filter((t) => t !== id) : [...choices.done, id] });
    return <div className="actions">{ticked ? !seen && button("Annuler", toggle, "quiet") : button(TICK_LABELS[id], toggle)}</div>;
  }
  if (id === "rembourser") return <div className="actions">{button("Je n’ai plus de crédit cher", () => void saveProfile({ ...view.profile, costlyDebt: false }))}</div>;
  if (id === "droit")
    return (
      <div className="actions">
        {button(done ? "Modifier ma situation" : "Donner ces deux chiffres", () => setOpen(true), done ? "quiet" : undefined)}
        {open && <ProfileForm profile={view.profile} onClose={close} />}
      </div>
    );
  if ((id === "lep" || id === "pea") && !done)
    return (
      <div className="actions">
        {button(id === "lep" ? "J’ai un LEP" : "J’ai un PEA", () => setOpen(true))}
        {open && <AccountForm envelope={id === "lep" ? "LEP" : "PEA"} name={id === "pea" && choices.platform ? `PEA chez ${PLATFORM_NAMES[choices.platform]}` : undefined} openedOn={id === "pea" ? (choices.openedOn ?? undefined) : undefined} onClose={close} />}
      </div>
    );
  if (id === "achat" || id === "cap") {
    if (!store.accounts.some((a) => a.pocket === "long")) return null;
    return (
      <div className="actions">
        {button("Noter un achat", () => setOpen(true), done ? "quiet" : undefined)}
        {open && <BuyDialog view={view} store={store} onClose={close} />}
      </div>
    );
  }
  return null;
}

const external = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);
const service = (page: string) => external(`https://www.service-public.gouv.fr/particuliers/vosdroits/${page}`, "service-public.gouv.fr");

/** Ce qu'il faut sous la main pour ce geste, et rien d'autre. */
function Detail({ id, view, store, banks, choices }: { id: GestureId; view: PlanView; store: Snapshot; banks: string[]; choices: Choices }): ReactNode {
  const comparison = store.advice?.comparison ?? null;
  switch (id) {
    case "droit":
    case "demander":
      return (
        <>
          {id === "droit" && (
            <p>
              Pas encore d’avis d’imposition à ton nom ? Pour une toute première déclaration, la banque peut accepter une déclaration sur l’honneur, puis ton avis dès que tu le reçois. Tant que tes parents te déclarent avec eux, tu ne peux pas avoir de LEP.
            </p>
          )}
          <p className="hint">
            Un seul <Term word="LEP" /> par personne. Règles et plafonds de revenus en métropole : {service("F2367")}.
          </p>
        </>
      );
    case "ranger":
      return (
        <section className="ahead-of">
          <h2>Dans quel ordre les remplir</h2>
          <LadderList ladder={savingsLadder(view.plan, view.reserves, view.rules)} advice={store.advice} />
        </section>
      );
    case "objectif":
      return (
        <p className="hint">
          {round(view.reserves.savings)} sur tes livrets aujourd’hui. MTM compte seulement les livrets en euros. Un livret manque ? Ajoute-le dans tes{" "}
          <a href="/comptes" onClick={follow}>
            comptes
          </a>
          .
        </p>
      );
    case "facon":
      return <WayChoice choices={choices} comparison={comparison} plan={view.plan} />;
    case "plateforme":
      return <PlatformChoice choices={choices} comparison={comparison} opened={view.reserves.hasPea || choices.openedOn !== null} plan={view.plan} banks={banks} nextBank={store.change?.to ?? null} />;
    case "pieces":
      return <PlatformHelp view={view} store={store} part="papers" />;
    case "ouvrir":
      return (
        <>
          <PlatformHelp view={view} store={store} part="open" />
          <OpeningDate choices={choices} />
          <p className="hint">
            Un seul <Term word="PEA" /> par personne. Règles : {service("F2385")}.
          </p>
        </>
      );
    case "fonds":
      return (
        <>
          <FundChoice choices={choices} comparison={comparison} plan={view.plan} />
          <FallPlan choices={choices} />
        </>
      );
    case "versement":
      return (
        <>
          <PaymentDay choices={choices} paidOn={store.advice?.flows?.pay?.last ?? null} />
          {choices.way !== "deleguee" && <PlatformHelp view={view} store={store} part="schedule" />}
        </>
      );
    case "achat":
      return store.accounts.some((a) => a.pocket === "long") ? (
        <>
          <MonthSection view={view} store={store} />
          {!choices.fall && <FallPlan choices={choices} />}
          <PeaState view={view} store={store} />
        </>
      ) : (
        <p>
          MTM a besoin de ton PEA pour y noter l’achat.{" "}
          <a href={gesturePath("pea")} onClick={follow}>
            L’ajouter d’abord
          </a>
        </p>
      );
    case "cap":
      return (
        <>
          <MonthSection view={view} store={store} />
          {!choices.fall && <FallPlan choices={choices} />}
          <YearSection view={view} store={store} />
          <PeaState view={view} store={store} />
          <p>
            <a href="/long-terme/projection" onClick={follow}>
              Voir où ça peut te mener
            </a>
          </p>
        </>
      );
    default:
      return null;
  }
}

/** Pendant que la réserve se remplit, les choix du PEA peuvent déjà se faire. */
const Ahead = ({ view, path }: { view: PlanView; path: Path }) => (
  <section className="ahead-of">
    <h2>En attendant, prépare la suite</h2>
    <ul className="gestures">
      {path.ahead.map((id) => (
        <li key={id}>
          <a href={gesturePath(id)} onClick={follow}>
            {gestureText(id, view.context, round).title}
          </a>
        </li>
      ))}
    </ul>
  </section>
);
