import { type Account, computePortfolio, idleCash, inEuros, isSavings, LEVELS, type Pocket, rulesAreStale, type StepId, sumTotals, type WealthDay, wealthChange, wealthHistory } from "@mtm/core";
import { Decimal } from "decimal.js";
import { type ReactNode, useMemo, useState } from "react";
import { AmountsToggle } from "./amounts.tsx";
import { activeStep, levelTrail, useJourney } from "./journey.ts";
import { actionOf, AdviceByline } from "./Advice.tsx";
import { accountName, day, gain, money, percent, POCKETS, round } from "./format.ts";
import { useInstall } from "./install.ts";
import { entriesOf, LogSection, Today, todaySignal } from "./Log.tsx";
import { months, stepTitle } from "./Plan.tsx";
import { Ahead } from "./Projection.tsx";
import { ProfileForm } from "./ProfileForm.tsx";
import { follow } from "./router.ts";
import { type Snapshot, toggleDone } from "./store.ts";
import { planTrail, Trail, type TrailData } from "./Trail.tsx";
import { type PlanView, usePlan } from "./usePlan.ts";
import { WealthChart } from "./WealthChart.tsx";

export function Home({ store }: { store: Snapshot }) {
  const view = usePlan(store);
  const portfolio = useMemo(() => computePortfolio(store.events, store.quotes), [store.events, store.quotes]);
  const { paper } = useJourney(store);
  const history = useMemo(() => wealthHistory(store.events, store.accounts.map((a) => a.id), store.quotes), [store.events, store.accounts, store.quotes]);
  const totalsOf = (keep: (a: Account) => boolean) => sumTotals(store.accounts.filter(keep).flatMap((a) => portfolio.accounts.get(a.id) ?? []));

  const pockets = (["reserve", "long", "court"] as Pocket[])
    .map((id) => {
      const t = totalsOf((a) => a.pocket === id);
      return { id, value: t.cash.plus(t.value) };
    })
    .filter((p) => !p.value.isZero());

  const urgent = view && store.accounts.length > 0 ? todaySignal(store.advice) : null;
  const hasLog = entriesOf(store.advice).some((e) => e.key !== urgent?.key);
  const wealth = <Money store={store} history={history} />;

  return (
    <>
      {store.accounts.length === 0 ? (
        <FirstAccounts described={view !== null} store={store} />
      ) : urgent ? (
        <Today signal={urgent} store={store} />
      ) : (
        <NextStep view={view} store={store} />
      )}
      {history.length > 0 && (
        <div className="layout">
          <div className="side">{hasLog ? <LogSection store={store} except={urgent?.key ?? null} /> : wealth}</div>
          <div className="side">
            {hasLog && wealth}
            {(pockets.length > 1 || paper) && (
              <ul className="lines">
                {pockets.map((p) => (
                  <li key={p.id} className={`dot-${p.id}`}>
                    <span>{POCKETS[p.id]}</span>
                    <strong>{money(p.value)}</strong>
                  </li>
                ))}
                {paper && (
                  <li className="dot-paper">
                    <span>
                      Simulation, argent fictif<small>Ne compte pas dans ton argent</small>
                    </span>
                    <strong>{round(paper.value)}</strong>
                  </li>
                )}
              </ul>
            )}
            {view && view.profile.expenses > 0 && (
              <Safety
                view={view}
                current={totalsOf((a) => a.envelope === "Compte courant" && inEuros(a)).cash}
                savings={totalsOf((a) => isSavings(a.envelope)).cash}
                livretA={totalsOf((a) => a.envelope === "Livret A").cash}
                noSavings={!store.accounts.some((a) => isSavings(a.envelope))}
              />
            )}
            <Ahead store={store} />
          </div>
        </div>
      )}
      {view && <AdviceByline bundle={store.advice} />}
      <Install />
    </>
  );
}

function Beacon({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <section className="beacon">
      <div className="beacon-text">
        <h2>{title}</h2>
        {children}
      </div>
      {action}
    </section>
  );
}

function FirstAccounts({ described, store }: { described: boolean; store: Snapshot }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Beacon
        title="Commence par tes comptes"
        action={
          <a className="button" href="/comptes" onClick={follow}>
            Ajouter mes comptes
          </a>
        }
      >
        <p>Connecte ta banque, ou note le solde de ton compte courant et de ton livret. MTM suivra ton argent à partir de ce jour.</p>
      </Beacon>
      {!described && (
        <section className="empty">
          <h2>Ensuite, décris ta situation</h2>
          <p>MTM calcule ta réserve et l’ordre dans lequel avancer.</p>
          <div className="actions">
            <button type="button" className="quiet" onClick={() => setOpen(true)}>
              Décrire ma situation
            </button>
          </div>
        </section>
      )}
      {open && <ProfileForm profile={store.profile} onClose={() => setOpen(false)} />}
    </>
  );
}

function NextStep({ view, store }: { view: PlanView | null; store: Snapshot }) {
  const [open, setOpen] = useState(false);
  if (!view)
    return (
      <>
        <Beacon
          title="Décris ta situation"
          action={
            <button type="button" onClick={() => setOpen(true)}>
              Décrire ma situation
            </button>
          }
        >
          <p>MTM calcule ta réserve et l’ordre dans lequel avancer.</p>
        </Beacon>
        {open && <ProfileForm profile={store.profile} onClose={() => setOpen(false)} />}
      </>
    );

  return (
    <section className="beacon week">
      <h2>Cette semaine</h2>
      <div className="lanes">
        <LongLane view={view} store={store} />
        <ActiveLane view={view} store={store} />
      </div>
    </section>
  );
}

function Lane({ name, trail, title, actions, children }: { name: string; trail?: TrailData; title: string; actions: ReactNode; children: ReactNode }) {
  return (
    <article className="lane">
      <p className="lane-name">{name}</p>
      {trail && <Trail {...trail} />}
      <h3>{title}</h3>
      {children}
      <div className="actions">{actions}</div>
    </article>
  );
}

function LongLane({ view, store }: { view: PlanView; store: Snapshot }) {
  const { plan, reserves } = view;
  const link = (text: string) => (
    <a className="button" href="/long-terme" onClick={follow}>
      {text}
    </a>
  );
  const index = plan.steps.findIndex((s) => s.state === "maintenant");
  const advised = plan.overspending ? null : actionOf(store.advice, "long", plan.steps[index]?.id ?? null, plan);
  if (advised)
    return (
      <Lane
        name={index < 0 ? "Long terme" : `Long terme, étape ${index + 1} sur ${plan.steps.length}`}
        trail={planTrail(plan)}
        title={advised.title}
        actions={
          <>
            {link(index < 0 ? "Voir mon plan" : "Voir l’étape")}
            <Done lane="long" store={store} />
          </>
        }
      >
        <p>{advised.why}</p>
      </Lane>
    );
  if (index < 0) {
    const investing = plan.steps.some((s) => s.id === "investir");
    return (
      <Lane name="Long terme" trail={planTrail(plan)} title={investing ? "Continue tes versements chaque mois" : "Ta réserve est complète"} actions={link("Voir mon plan")}>
        <p>
          {investing
            ? "Ta réserve est prête et tes placements ont commencé. La régularité fait le reste."
            : "Tu auras besoin de ton argent dans moins de cinq ans : garde-le sur des livrets, sans risque de perte."}
        </p>
      </Lane>
    );
  }
  const { id } = plan.steps[index]!;
  return (
    <Lane name={`Long terme, étape ${index + 1} sur ${plan.steps.length}`} trail={planTrail(plan)} title={stepTitle(view, id)} actions={link("Voir l’étape")}>
      <p>{plan.overspending ? "Tes dépenses dépassent tes revenus : équilibre d’abord ton mois, puis avance vers cette étape." : why(view, id)}</p>
      {id === "reserve" && <progress value={Math.min(Math.max(0, reserves.savings), plan.cushionTarget)} max={plan.cushionTarget || 1} aria-label="Réserve constituée" />}
    </Lane>
  );
}

function Done({ lane, store }: { lane: "long" | "court"; store: Snapshot }) {
  const done = store.week.done.includes(lane);
  return (
    <button type="button" className="quiet" aria-pressed={done} onClick={() => void toggleDone(lane)}>
      {done ? "Fait. Annuler" : "C’est fait"}
    </button>
  );
}

function ActiveLane({ view, store }: { view: PlanView; store: Snapshot }) {
  const journey = useJourney(store);
  const { level } = journey.status;
  const step = activeStep(store, journey);
  // Les leçons et les changements de niveau avancent en cours de semaine : leur texte reste calculé.
  const advised = step.action === "ordre" ? actionOf(store.advice, "court", level, view.plan) : null;
  return (
    <Lane
      name={level === 0 ? "Court terme" : `Court terme, niveau ${level} sur ${LEVELS.length}`}
      trail={level === 0 ? undefined : levelTrail(level)}
      title={advised?.title ?? step.title}
      actions={
        <>
          <a className="button" href="/court-terme" onClick={follow}>
            {step.open}
          </a>
          {advised && <Done lane="court" store={store} />}
        </>
      }
    >
      <p>{advised?.why ?? step.text}</p>
    </Lane>
  );
}

const why = ({ plan, rules }: PlanView, id: StepId): string =>
  ({
    dettes: "Un crédit cher coûte en général plus que ce qu’un placement rapporte. Le rembourser passe avant tout le reste.",
    lep: `C’est un livret garanti qui rapporte ${percent(rules.lep.rate)}, contre ${percent(rules.livretA.rate)} pour le Livret A. Il est réservé aux revenus modestes.`,
    reserve: `Il te manque ${round(plan.cushionMissing)}. Vise ${months(plan.cushionMonths)} de dépenses, pour encaisser un coup dur.`,
    pea: "C’est l’enveloppe la plus avantageuse pour investir en actions sur la durée. Une petite somme suffit pour l’ouvrir.",
    investir: "À date fixe, sur un fonds diversifié. Sa valeur peut baisser : n’y mets que l’argent dont tu te passeras longtemps.",
  })[id];

const RANGES = [
  { name: "30 jours", days: 30 },
  { name: "1 an", days: 365 },
  { name: "Tout", days: Infinity },
] as const;
const localDay = (daysAgo = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toLocaleDateString("sv-SE");
};
const NOTHING = { added: [] as string[], addedAmount: new Decimal(0) };

/** Les relevés de la période, prolongés jusqu'à aujourd'hui par le dernier solde connu. */
function within(days: WealthDay[], from: string, today: string) {
  const inside = days.filter((d) => d.date > from);
  const before = days.findLast((d) => d.date <= from);
  if (before) inside.unshift({ date: from, total: before.total, ...NOTHING });
  const last = inside.at(-1);
  if (last && last.date < today) inside.push({ date: today, total: last.total, ...NOTHING });
  return inside;
}

function Money({ store, history }: { store: Snapshot; history: WealthDay[] }) {
  const [range, setRange] = useState<(typeof RANGES)[number]>(RANGES[0]);
  const long = history[0]!.date <= localDay(31);
  const from = !long || range.days === Infinity ? "" : localDay(range.days);
  const days = within(history, from, localDay());
  const change = wealthChange(history, from)!;
  const names = (ids: string[]) => ids.map((id) => accountName(store.accounts, id)).join(", ");
  const addedLater = days.slice(1).some((d) => d.added.length > 0);
  return (
    <section className="money">
      <h2>Ton argent</h2>
      <AmountsToggle />
      <p className="figure">{money(history.at(-1)!.total)}</p>
      {days.length < 2 ? (
        <p className="hint">Le suivi commence aujourd’hui. La courbe se dessinera dès demain.</p>
      ) : (
        <>
          <p className="hint">
            {gain(change.amount)} {change.since === from ? `en ${range.name}` : `depuis le ${day(change.since)}`}
          </p>
          {long && (
            <div className="ranges" role="group" aria-label="Période">
              {RANGES.map((r) => (
                <button key={r.name} type="button" className={r === range ? undefined : "quiet"} aria-pressed={r === range} onClick={() => setRange(r)}>
                  {r.name}
                </button>
              ))}
            </div>
          )}
          <WealthChart key={from} days={days} names={names} />
          {addedLater && <p className="hint">Un compte ajouté en cours de route fait monter la courbe, mais son premier solde n’est pas compté comme un gain.</p>}
          <details>
            <summary>Voir les relevés</summary>
            <div className="readings">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {days.toReversed().map((d) => (
                    <tr key={d.date}>
                      <th scope="row">
                        {day(d.date)}
                        {d.added.length > 0 && <small>Ajouté : {names(d.added)}</small>}
                      </th>
                      <td data-label="Total">{money(d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function Safety(props: { view: PlanView; current: Decimal; savings: Decimal; livretA: Decimal; noSavings: boolean }) {
  const { plan, profile, rules } = props.view;
  const { idle, yearlyInterest } = idleCash(props.current, props.livretA, profile.expenses, rules);
  const covered = Decimal.max(0, props.current.plus(props.savings)).div(profile.expenses).toDecimalPlaces(1, Decimal.ROUND_DOWN).toNumber();
  const stale = rulesAreStale(rules, localDay());
  return (
    <section className="safety">
      <h2>Ta sécurité</h2>
      <p>
        Tes comptes couvrent {covered.toLocaleString("fr-FR")} mois de dépenses. Ton plan vise {plan.cushionMonths} mois sur livrets.
      </p>
      {!idle.isZero() && (
        <p className="hint">
          {round(idle.toNumber())} dorment sur tes comptes courants, au-delà d’un mois de dépenses.{" "}
          {yearlyInterest.isZero()
            ? "Ton Livret A est déjà plein."
            : `Sur un Livret A à ${percent(rules.livretA.rate)}, ils rapporteraient environ ${round(yearlyInterest.toNumber())} par an.${stale ? " Ce taux a pu changer : vérifie-le." : ""}`}
        </p>
      )}
      {props.noSavings && (
        <p className="hint">
          Tu as un livret ? S’il n’est pas arrivé avec ta banque, ajoute-le dans tes{" "}
          <a href="/comptes" onClick={follow}>
            comptes
          </a>
          .
        </p>
      )}
    </section>
  );
}

const DISMISSED = "mtm-installation-refusée";

function Install() {
  const { installed, install } = useInstall();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED) !== null);
  const isApple = /iPhone|iPad/.test(navigator.userAgent);
  if (installed || dismissed || (!install && !isApple)) return null;
  return (
    <section className="install">
      <p className="hint">{install ? "Installe MTM pour l’ouvrir comme une application." : "Pour installer MTM : dans Safari, touche Partager, puis Sur l’écran d’accueil."}</p>
      <div className="actions">
        {install && (
          <button type="button" className="quiet" onClick={install}>
            Installer
          </button>
        )}
        <button
          type="button"
          className="link"
          onClick={() => {
            localStorage.setItem(DISMISSED, "1");
            setDismissed(true);
          }}
        >
          Plus tard
        </button>
      </div>
    </section>
  );
}
