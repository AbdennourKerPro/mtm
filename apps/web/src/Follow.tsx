import { activeOperations, byHand, computePortfolio, fiveYears, longAccount, noteValue, parseAmount, parseEvent, platformRows, type Position, procedureOf, type Procedure, type Purchase, type PurchaseDraft, purchaseDraft, purchasePayload, purchaseTotal, PLATFORM_NAMES } from "@mtm/core";
import { Decimal } from "decimal.js";
import { useMemo, useState } from "react";
import { Source } from "./Advice.tsx";
import { Dialog, Field } from "./Form.tsx";
import { day, money, price, quantity } from "./format.ts";
import { knownAssets } from "./History.tsx";
import { ImportForm } from "./ImportForm.tsx";
import { OperationForm } from "./OperationForm.tsx";
import { addEvents, deviceId, saveChoices, saveValues, type Snapshot } from "./store.ts";
import type { PlanView } from "./usePlan.ts";

const today = () => new Date().toLocaleDateString("sv-SE");
const typed = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/** Noter un achat : préparé par MTM quand le fonds est choisi, sinon le formulaire complet. */
export function BuyDialog({ view, store, onClose }: { view: PlanView; store: Snapshot; onClose: () => void }) {
  const [other, setOther] = useState(false);
  const draft = useMemo(
    () =>
      purchaseDraft({
        choices: view.choices,
        comparison: store.advice?.comparison ?? null,
        closes: store.quotes,
        accounts: store.accounts,
        events: store.events,
        flows: store.advice?.flows ?? null,
        monthly: view.plan.monthlyEquity,
        today: today(),
      }),
    // L'achat préparé ne bouge plus pendant la saisie.
    [],
  );
  if (!draft || other) return <OperationForm accounts={store.accounts.filter((a) => a.pocket === "long")} assets={knownAssets(store.events)} onClose={onClose} />;
  return <PurchaseForm draft={draft} store={store} onOther={() => setOther(true)} onClose={onClose} />;
}

function PurchaseForm({ draft, store, onOther, onClose }: { draft: PurchaseDraft; store: Snapshot; onOther: () => void; onClose: () => void }) {
  const [on, setOn] = useState(draft.day);
  const [amount, setAmount] = useState(draft.amount > 0 ? typed(draft.amount) : "");
  const [count, setCount] = useState(typed(draft.quantity));
  const [unit, setUnit] = useState(typed(draft.price));
  const [fees, setFees] = useState(typed(draft.fees));
  const [deposit, setDeposit] = useState(true);
  const [error, setError] = useState("");

  const number = (v: string) => {
    const parsed = parseAmount(v);
    return parsed === null || parsed.startsWith("-") ? null : new Decimal(parsed);
  };
  const purchase = ((): Purchase | null => {
    const paid = number(fees || "0");
    if (!paid) return null;
    if (draft.byAmount) {
      const total = number(amount);
      return total?.gt(paid) ? { day: on, amount: total, fees: paid } : null;
    }
    const [q, p] = [number(count), number(unit)];
    return q?.gt(0) && p?.gt(0) ? { day: on, quantity: q, price: p, fees: paid } : null;
  })();
  const cash = useMemo(() => computePortfolio(store.events).accounts.get(draft.account)?.cash ?? new Decimal(0), []);
  const sum = purchase && purchaseTotal(draft, purchase, cash);

  return (
    <Dialog title="Noter mon achat" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!purchase || !sum) return setError("Vérifie les nombres : ils doivent être supérieurs à zéro, par exemple 12,5.");
          const common = { recordedAt: new Date().toISOString(), deviceId: await deviceId() };
          await addEvents([
            ...(deposit && sum.deposit
              ? [parseEvent({ ...common, id: crypto.randomUUID(), type: "deposit", date: sum.deposit.day, payload: { accountId: draft.account, currency: "EUR", rate: "1", amount: sum.deposit.amount.toFixed() } })]
              : []),
            parseEvent({ ...common, id: crypto.randomUUID(), type: "buy", date: on, payload: purchasePayload(draft, purchase) }),
          ]);
          onClose();
        }}
      >
        <p>
          <strong>{draft.asset.name}</strong>
        </p>
        <p className="hint">
          {draft.transfer ? `Préparé d’après ton versement de ${price(draft.transfer.amount)} du ${day(draft.transfer.day)}. ` : ""}
          Corrige d’après l’avis d’opéré de ta plateforme, le document qui confirme l’achat.
        </p>
        <Field label="Date de l’achat">
          <input type="date" value={on} max={today()} required onChange={(e) => setOn(e.target.value)} />
        </Field>
        {draft.byAmount ? (
          <Field label="Somme investie" hint="Ce fonds n’a pas de cours public : MTM suit la somme, puis la valeur que tu recopieras de temps en temps.">
            <input inputMode="decimal" value={amount} required autoComplete="off" onChange={(e) => setAmount(e.target.value)} />
          </Field>
        ) : (
          <div className="pair top">
            <Field label="Nombre de parts" hint={draft.quantity === null ? undefined : "Estimé par MTM."}>
              <input inputMode="decimal" value={count} required autoComplete="off" onChange={(e) => setCount(e.target.value)} />
            </Field>
            <Field label="Prix d’une part" hint={draft.priceOn ? `Cours du ${day(draft.priceOn)}.` : undefined}>
              <input inputMode="decimal" value={unit} required autoComplete="off" onChange={(e) => setUnit(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Frais" hint={draft.fees > 0 ? "D’après les tarifs relevés par MTM pour ta plateforme." : "0 s’il n’y en a pas."}>
          <input inputMode="decimal" value={fees} autoComplete="off" onChange={(e) => setFees(e.target.value)} />
        </Field>
        {sum && <p>Total : {money(sum.total)}, frais compris.</p>}
        {sum?.deposit && (
          <label className="check">
            <input type="checkbox" checked={deposit} onChange={(e) => setDeposit(e.target.checked)} />
            <span>
              Noter aussi le versement de {money(sum.deposit.amount)} du {day(sum.deposit.day)}.
            </span>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="submit">Enregistrer l’achat</button>
        <button type="button" className="link" onClick={onOther}>
          Noter autre chose
        </button>
      </form>
    </Dialog>
  );
}

function ValueForm({ position, store, onClose }: { position: Position; store: Snapshot; onClose: () => void }) {
  const [error, setError] = useState("");
  return (
    <Dialog title="Mettre à jour la valeur" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const total = parseAmount(String(new FormData(e.currentTarget).get("total")));
          if (total === null || total.startsWith("-")) return setError("La valeur doit être un nombre, par exemple 1 250,40.");
          await saveValues(noteValue(store.values, position, Number(total), today()));
          onClose();
        }}
      >
        <Field label={`Valeur de ${position.asset.name} aujourd’hui`} hint="Le montant total affiché par ta plateforme, en euros.">
          <input name="total" inputMode="decimal" required autoComplete="off" autoFocus />
        </Field>
        {error && <p role="alert">{error}</p>}
        <button type="submit">Garder cette valeur</button>
      </form>
    </Dialog>
  );
}
/** Le bouton d'un placement sans cours public. Rien pour les autres. */
export function UpdateValue({ position, store }: { position: Position; store: Snapshot }) {
  const [open, setOpen] = useState(false);
  if (!byHand(position, store.values, store.advice?.market?.unpriced ?? [])) return null;
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)} aria-label={`Mettre à jour la valeur de ${position.asset.name}`}>
        Mettre à jour la valeur
      </button>
      {open && <ValueForm position={position} store={store} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Une minute par trimestre : ce que MTM compte, face à ce que dit la plateforme. */
function StatementCheck({ positions, procedure, store, onClose }: { positions: Position[]; procedure: Procedure | null; store: Snapshot; onClose: () => void }) {
  const [importing, setImporting] = useState(false);
  if (importing) return <ImportForm accounts={store.accounts.filter((a) => a.pocket === "long")} store={store} onClose={onClose} />;
  return (
    <Dialog title="Vérifier avec mon relevé" onClose={onClose}>
      {procedure?.statement && <p>{procedure.statement}</p>}
      <p>MTM compte ceci. Ton relevé dit-il la même chose ?</p>
      <ul className="moves">
        {positions.map((p) => (
          <li key={p.accountId + p.asset.id}>
            <span>{p.asset.name}</span>
            <strong>{byHand(p, store.values, store.advice?.market?.unpriced ?? []) ? money(p.value) : `${quantity(p.quantity)} ${p.quantity.gt(1) ? "parts" : "part"}`}</strong>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" onClick={() => void saveChoices({ ...store.choices, statementOn: today() }).then(onClose)}>
          Oui, c’est pareil
        </button>
        <button type="button" className="quiet" onClick={() => setImporting(true)}>
          Comparer un fichier CSV
        </button>
      </div>
      <p className="hint">Un écart, et pas de fichier CSV ? Dans l’historique, annule l’opération fausse, puis note la bonne.</p>
    </Dialog>
  );
}

/** Sous le geste du mois : l'état du PEA, et ce qu'il faut vérifier de temps en temps. */
export function PeaState({ view, store }: { view: PlanView; store: Snapshot }) {
  const [checking, setChecking] = useState(false);
  const portfolio = useMemo(() => computePortfolio(store.events, store.quotes), [store.events, store.quotes]);
  const account = longAccount(store.accounts);
  if (!account) return null;
  const long = new Set(store.accounts.filter((a) => a.pocket === "long").map((a) => a.id));
  const positions = portfolio.positions.filter((p) => long.has(p.accountId));
  const five = account.envelope === "PEA" ? fiveYears(account, view.choices) : null;
  const noted = activeOperations(store.events).findLast((e) => e.type === "buy" && long.has(e.payload.accountId));
  const procedure = procedureOf(store.advice?.procedures, view.choices.platform);
  return (
    <section className="pea-state">
      <h2>{account.name}</h2>
      <dl>
        {five && (
          <>
            <dt>{five > today() ? "Aura 5 ans" : "A eu 5 ans"}</dt>
            <dd>Le {day(five)}</dd>
          </>
        )}
        {noted && (
          <>
            <dt>Dernier achat noté</dt>
            <dd>Le {day(noted.date)}</dd>
          </>
        )}
        {view.choices.statementOn && (
          <>
            <dt>Vérifié avec ton relevé</dt>
            <dd>Le {day(view.choices.statementOn)}</dd>
          </>
        )}
      </dl>
      {five && five > today() && <p className="hint">Avant ses 5 ans, un retrait ferme en général le PEA.</p>}
      {positions.length > 0 && (
        <div className="actions">
          <button type="button" className="quiet" onClick={() => setChecking(true)}>
            Vérifier avec mon relevé
          </button>
          {positions.map((p) => (
            <UpdateValue key={p.accountId + p.asset.id} position={p} store={store} />
          ))}
        </div>
      )}
      {checking && <StatementCheck positions={positions} procedure={procedure} store={store} onClose={() => setChecking(false)} />}
    </section>
  );
}

/** Ce que demande la plateforme choisie, pour ce geste. */
export function PlatformHelp({ view, store, part }: { view: PlanView; store: Snapshot; part: "papers" | "open" | "schedule" }) {
  const { platform } = view.choices;
  if (!platform) return null;
  const name = PLATFORM_NAMES[platform];
  const known = procedureOf(store.advice?.procedures, platform);
  const site = known?.source ?? platformRows(store.advice?.comparison ?? null).find((p) => p.id === platform)?.source;
  const list = part === "papers" ? known?.papers : part === "open" ? known?.open : known?.schedule ? [known.schedule] : [];
  const title = part === "papers" ? `Ce que demande ${name}` : part === "open" ? `Ouvrir ton PEA chez ${name}` : `Programmer l’achat chez ${name}`;
  const Items = part === "open" ? "ol" : "ul";
  return (
    <section className="procedure">
      <h2>{title}</h2>
      {!list?.length ? (
        <p>{part === "schedule" ? "MTM n’a pas trouvé d’achat automatique dans son PEA. Tu passeras l’ordre toi-même, une fois par mois." : "MTM n’a pas trouvé la liste exacte. Elle s’affiche au début de la demande, sur le site de la plateforme."}</p>
      ) : part === "schedule" ? (
        <p>{list[0]}</p>
      ) : (
        <Items>
          {list.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </Items>
      )}
      {site && <Source url={site} readOn={known?.readOn ?? view.rules.checkedOn} />}
    </section>
  );
}
