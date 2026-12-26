import { type Account, computePortfolio, idleCash, isSavings, RULES, sumTotals, type Totals, type WealthDay, wealthChange, wealthHistory } from "@mtm/core";
import { Decimal } from "decimal.js";
import { useMemo, useState } from "react";
import { accountName, day, gain, money, percent, round } from "./format.ts";
import { follow } from "./router.ts";
import type { Snapshot } from "./store.ts";
import { usePlan } from "./usePlan.ts";
import { WealthChart } from "./WealthChart.tsx";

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

export function Indicators({ store }: { store: Snapshot }) {
  const [range, setRange] = useState<(typeof RANGES)[number]>(RANGES[0]);
  const view = usePlan(store);
  const portfolio = useMemo(() => computePortfolio(store.events), [store.events]);
  const history = useMemo(() => wealthHistory(store.events, store.accounts.map((a) => a.id)), [store.events, store.accounts]);

  const last = history.at(-1);
  if (!last)
    return (
      <section className="empty">
        <h2>Rien à mesurer pour l’instant</h2>
        <p>Connecte ta banque ou ajoute un compte avec son solde : MTM suivra ton patrimoine à partir de ce jour.</p>
        <div className="actions">
          <a className="button" href="/portefeuille" onClick={follow}>
            Aller au portefeuille
          </a>
        </div>
      </section>
    );

  const today = localDay();
  const long = history[0]!.date <= localDay(31);
  const from = !long || range.days === Infinity ? "" : localDay(range.days);
  const days = within(history, from, today);
  const change = wealthChange(history, from)!;
  const names = (ids: string[]) => ids.map((id) => accountName(store.accounts, id)).join(", ");
  const addedLater = days.slice(1).some((d) => d.added.length > 0);

  const totalsOf = (keep: (a: Account) => boolean) => sumTotals(store.accounts.filter(keep).flatMap((a) => portfolio.accounts.get(a.id) ?? []));
  const invested = store.accounts.filter((a) => a.pocket !== "reserve");

  return (
    <>
      <section className="wealth">
        <p className="hero">
          <span>Patrimoine suivi</span>
          <strong>{money(last.total)}</strong>
        </p>
        {days.length > 1 ? (
          <>
            {long && (
              <div className="ranges" role="group" aria-label="Période">
                {RANGES.map((r) => (
                  <button key={r.name} type="button" className={r === range ? undefined : "quiet"} aria-pressed={r === range} onClick={() => setRange(r)}>
                    {r.name}
                  </button>
                ))}
              </div>
            )}
            <p>
              <strong>{gain(change.amount)}</strong> depuis le {day(change.since)}
            </p>
            <WealthChart key={from} days={days} names={names} />
            {addedLater && <p className="hint">Un compte ajouté en cours de route fait monter la courbe, mais son premier solde n’est pas compté comme un gain.</p>}
            <details>
              <summary>Voir les relevés</summary>
              <div className="readings">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Patrimoine</th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.toReversed().map((d) => (
                      <tr key={d.date}>
                        <th scope="row">
                          {day(d.date)}
                          {d.added.length > 0 && <small>Ajouté : {names(d.added)}</small>}
                        </th>
                        <td data-label="Patrimoine">{money(d.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : (
          <p className="hint">Le suivi commence aujourd’hui. La courbe se dessinera dès demain, un relevé après l’autre.</p>
        )}
      </section>

      <Reserve store={store} view={view} current={totalsOf((a) => a.envelope === "Compte courant").cash} savings={totalsOf((a) => isSavings(a.envelope)).cash} livretA={totalsOf((a) => a.envelope === "Livret A").cash} />

      <Split
        rows={store.accounts.flatMap((a) => {
          const t = portfolio.accounts.get(a.id);
          return t ? [{ id: a.id, name: a.name, value: t.cash.plus(t.cost) }] : [];
        })}
      />

      {invested.length > 0 && <Placements totals={totalsOf((a) => a.pocket !== "reserve")} />}
    </>
  );
}

function Reserve(props: { store: Snapshot; view: ReturnType<typeof usePlan>; current: Decimal; savings: Decimal; livretA: Decimal }) {
  const { store, view, current, savings, livretA } = props;
  const expenses = view?.profile.expenses ?? 0;
  const { idle, yearlyInterest } = idleCash(current, livretA, expenses);
  const noSavings = !store.accounts.some((a) => isSavings(a.envelope));
  const stale = localDay() > RULES.livretA.until;
  const months = (v: Decimal) => {
    const n = Decimal.max(0, v).div(expenses).toDecimalPlaces(1, Decimal.ROUND_DOWN).toNumber();
    return `${n.toLocaleString("fr-FR")} mois`;
  };
  return (
    <section className="figures">
      <h2>Ta sécurité</h2>
      {!view || expenses === 0 ? (
        <>
          <p>Indique tes dépenses mensuelles pour savoir combien de temps tu tiendrais sans revenus.</p>
          <div className="actions">
            <a className="button" href="/plan" onClick={follow}>
              Décrire ma situation
            </a>
          </div>
        </>
      ) : (
        <dl>
          <div>
            <dt>Dépenses couvertes</dt>
            <dd>{months(current.plus(savings))}</dd>
            <dd className="hint">
              Dont {months(savings)} sur tes livrets. Ton plan vise {view.plan.cushionMonths} mois sur livrets.
            </dd>
          </div>
          <div>
            <dt>Argent qui dort</dt>
            <dd>{round(idle.toNumber())}</dd>
            <dd className="hint">
              {idle.isZero()
                ? "Tes comptes courants ne dépassent pas un mois de dépenses."
                : yearlyInterest.isZero()
                  ? "Sur tes comptes courants, au-delà d’un mois de dépenses. Ton Livret A est déjà plein."
                  : `Sur tes comptes courants, au-delà d’un mois de dépenses. Sur un Livret A à ${percent(RULES.livretA.rate)}, il rapporterait environ ${round(yearlyInterest.toNumber())} par an.${stale ? " Ce taux a pu changer : vérifie-le." : ""}`}
            </dd>
          </div>
        </dl>
      )}
      {noSavings && (
        <p className="hint">
          Tu as un livret ? S’il n’est pas arrivé avec ta banque, ajoute-le avec son solde dans le{" "}
          <a href="/portefeuille" onClick={follow}>
            portefeuille
          </a>
          .
        </p>
      )}
    </section>
  );
}

/** Une seule couleur : c'est le nom sur chaque ligne qui dit de quel compte il s'agit. */
function Split({ rows }: { rows: { id: string; name: string; value: Decimal }[] }) {
  const sorted = [...rows].sort((a, b) => b.value.comparedTo(a.value));
  const owned = sorted.reduce((sum, r) => sum.plus(Decimal.max(0, r.value)), new Decimal(0));
  if (sorted.length < 2 || owned.isZero()) return null;
  return (
    <section className="split">
      <h2>Où est ton argent</h2>
      <ul>
        {sorted.map((r) => {
          const share = Decimal.max(0, r.value).div(owned).times(100);
          return (
            <li key={r.id}>
              <span>{r.name}</span>
              <span className="amount">{money(r.value)}</span>
              <div className="bar" aria-hidden="true">
                {share.gt(0) && <div style={{ width: `${share.toNumber()}%` }} />}
              </div>
              <span className="hint">{r.value.isNegative() ? "Solde négatif" : percent(share.toDecimalPlaces(0).toNumber())}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Placements({ totals }: { totals: Totals }) {
  return (
    <section className="figures">
      <h2>Tes placements</h2>
      <dl>
        <div>
          <dt>Investi</dt>
          <dd>{money(totals.cost)}</dd>
        </div>
        <div>
          <dt>Gains réalisés et dividendes</dt>
          <dd>{gain(totals.realized.plus(totals.dividends))}</dd>
        </div>
        <div>
          <dt>Frais payés</dt>
          <dd>{money(totals.fees)}</dd>
        </div>
      </dl>
      <p className="hint">Tes titres sont comptés à leur prix d’achat. Leur valeur du jour s’affichera quand les cours seront branchés.</p>
    </section>
  );
}
