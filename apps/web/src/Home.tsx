import { type Account, computePortfolio, idleCash, isSavings, type Pocket, RULES, type StepId, sumTotals, type WealthDay, wealthChange, wealthHistory } from "@mtm/core";
import { Decimal } from "decimal.js";
import { type ReactNode, useMemo, useState } from "react";
import { accountName, day, gain, money, percent, POCKETS, round } from "./format.ts";
import { useInstall } from "./install.ts";
import { months, stepTitle } from "./Plan.tsx";
import { ProfileForm } from "./ProfileForm.tsx";
import { follow } from "./router.ts";
import type { Snapshot } from "./store.ts";
import { Trail } from "./Trail.tsx";
import { type PlanView, usePlan } from "./usePlan.ts";
import { WealthChart } from "./WealthChart.tsx";

export function Home({ store }: { store: Snapshot }) {
  const view = usePlan(store);
  const portfolio = useMemo(() => computePortfolio(store.events), [store.events]);
  const history = useMemo(() => wealthHistory(store.events, store.accounts.map((a) => a.id)), [store.events, store.accounts]);
  const totalsOf = (keep: (a: Account) => boolean) => sumTotals(store.accounts.filter(keep).flatMap((a) => portfolio.accounts.get(a.id) ?? []));

  const pockets = (["reserve", "long", "court"] as Pocket[])
    .map((id) => {
      const t = totalsOf((a) => a.pocket === id);
      return { id, value: t.cash.plus(t.cost) };
    })
    .filter((p) => !p.value.isZero());

  return (
    <>
      {store.accounts.length === 0 ? <FirstAccounts described={view !== null} store={store} /> : <NextStep view={view} store={store} />}
      {history.length > 0 && (
        <div className="layout">
          <Money store={store} history={history} />
          <div className="side">
            {pockets.length > 1 && (
              <ul className="lines">
                {pockets.map((p) => (
                  <li key={p.id} className={`dot-${p.id}`}>
                    <span>{POCKETS[p.id]}</span>
                    <strong>{money(p.value)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {view && view.profile.expenses > 0 && (
              <Safety
                view={view}
                current={totalsOf((a) => a.envelope === "Compte courant").cash}
                savings={totalsOf((a) => isSavings(a.envelope)).cash}
                livretA={totalsOf((a) => a.envelope === "Livret A").cash}
                noSavings={!store.accounts.some((a) => isSavings(a.envelope))}
              />
            )}
          </div>
        </div>
      )}
      <Install />
    </>
  );
}

function Beacon({ title, action, trail, children }: { title: string; action: ReactNode; trail?: ReactNode; children: ReactNode }) {
  return (
    <section className="beacon">
      {trail}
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

  const { plan, reserves } = view;
  const trail = <Trail steps={plan.steps} />;
  const link = (text: string) => (
    <a className="button" href="/plan" onClick={follow}>
      {text}
    </a>
  );
  const index = plan.steps.findIndex((s) => s.state === "maintenant");
  if (index < 0)
    return plan.steps.some((s) => s.id === "investir") ? (
      <Beacon title="Continue tes versements chaque mois" trail={trail} action={link("Voir mon plan")}>
        <p>Ta réserve est prête et tes placements ont commencé. La régularité fait le reste.</p>
      </Beacon>
    ) : (
      <Beacon title="Ta réserve est complète" trail={trail} action={link("Voir mon plan")}>
        <p>Tu auras besoin de ton argent dans moins de cinq ans : garde-le sur des livrets, sans risque de perte.</p>
      </Beacon>
    );

  const { id } = plan.steps[index]!;
  return (
    <Beacon title={stepTitle(view, id)} trail={trail} action={link("Voir cette étape")}>
      <p>{plan.overspending ? "Tes dépenses dépassent tes revenus : équilibre d’abord ton mois, puis avance vers cette étape." : why(view, id, index + 1)}</p>
      {id === "reserve" && <progress value={Math.min(Math.max(0, reserves.savings), plan.cushionTarget)} max={plan.cushionTarget || 1} aria-label="Réserve constituée" />}
    </Beacon>
  );
}

const why = ({ plan }: PlanView, id: StepId, rank: number): string =>
  ({
    dettes: "Un crédit cher coûte en général plus que ce qu’un placement rapporte. Le rembourser passe avant tout le reste.",
    lep: `C’est un livret garanti qui rapporte ${percent(RULES.lep.rate)}, contre ${percent(RULES.livretA.rate)} pour le Livret A. Il est réservé aux revenus modestes.`,
    reserve: `Il te manque ${round(plan.cushionMissing)}. C’est l’étape ${rank} de ton plan : une réserve de ${months(plan.cushionMonths)} de dépenses.`,
    pea: "C’est l’enveloppe la plus avantageuse pour investir en actions sur la durée. Une petite somme suffit pour l’ouvrir.",
    investir: "À date fixe, sur un fonds diversifié. Sa valeur peut baisser : n’y mets que l’argent dont tu te passeras longtemps.",
    court: "",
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
  const { plan, profile } = props.view;
  const { idle, yearlyInterest } = idleCash(props.current, props.livretA, profile.expenses);
  const covered = Decimal.max(0, props.current.plus(props.savings)).div(profile.expenses).toDecimalPlaces(1, Decimal.ROUND_DOWN).toNumber();
  const stale = localDay() > RULES.livretA.until;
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
            : `Sur un Livret A à ${percent(RULES.livretA.rate)}, ils rapporteraient environ ${round(yearlyInterest.toNumber())} par an.${stale ? " Ce taux a pu changer : vérifie-le." : ""}`}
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
