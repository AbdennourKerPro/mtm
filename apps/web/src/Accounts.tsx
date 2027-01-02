import { type Account, activeOperations, BANK_DEVICE, byHand, computePortfolio, emptyTotals, inEuros, isManual, type Pocket, type Portfolio, type Position, savingsLadder, sumTotals } from "@mtm/core";
import { UpdateValue } from "./Follow.tsx";
import { Decimal } from "decimal.js";
import { type ReactNode, useMemo, useState } from "react";
import { AccountForm, BalanceForm } from "./AccountForm.tsx";
import { AmountsToggle } from "./amounts.tsx";
import { Banks } from "./Banks.tsx";
import { amountIn, day, gain, money, POCKETS, price, quantity, share } from "./format.ts";
import { knownAssets } from "./History.tsx";
import { Term } from "./Lexicon.tsx";
import { Month } from "./Month.tsx";
import { OperationForm } from "./OperationForm.tsx";
import { follow } from "./router.ts";
import { LadderList } from "./Savings.tsx";
import { SwitchSteps } from "./Switch.tsx";
import type { Snapshot } from "./store.ts";
import type { useBanks } from "./useBanks.ts";
import { usePlan } from "./usePlan.ts";

type BankState = ReturnType<typeof useBanks>;

/** Les comptes que la banque tient à jour. Si elle cesse de répondre pour l'un d'eux, il redevient modifiable à la main. */
function fedByBank(store: Snapshot, status: BankState["status"]) {
  if (status && !status.connections.some((c) => !c.error)) return new Set<string>();
  const last = new Map<string, { bank: boolean; date: string }>();
  let latest = "";
  for (const e of activeOperations(store.events)) {
    if (e.type !== "balance") continue;
    const bank = e.deviceId === BANK_DEVICE;
    last.set(e.payload.accountId, { bank, date: e.date });
    if (bank) latest = e.date;
  }
  return new Set([...last].filter(([, l]) => l.bank && l.date === latest).map(([id]) => id));
}

export function Accounts({ store, banks }: { store: Snapshot; banks: BankState }) {
  const [balancing, setBalancing] = useState<Account | null>(null);
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  const [trading, setTrading] = useState(false);
  const portfolio = useMemo(() => computePortfolio(store.events, store.quotes), [store.events, store.quotes]);
  const fed = useMemo(() => fedByBank(store, banks.status), [store.events, banks.status]);

  const view = usePlan(store);

  const totalsOf = (accounts: Account[]) => sumTotals(accounts.flatMap((a) => portfolio.accounts.get(a.id) ?? []));
  const all = totalsOf(store.accounts);
  const reserve = store.accounts.filter((a) => a.pocket === "reserve");
  const invested = store.accounts.filter((a) => a.pocket !== "reserve");
  const hidden = store.allAccounts.filter((a) => a.hidden);
  const hasHistory = store.allAccounts.some((a) => a.pocket !== "reserve") || activeOperations(store.events).some((e) => e.type !== "balance");

  return (
    <>
      {portfolio.issues.length > 0 && (
        <p className="issue" role="status">
          {portfolio.issues.length} {portfolio.issues.length > 1 ? "opérations n’ont pas pu être comptées" : "opération n’a pas pu être comptée"}. Le
          détail est dans l’historique.
        </p>
      )}
      <div className={store.accounts.length > 0 ? "layout accounts" : "layout"}>
        <section className="overview">
          {store.accounts.length > 0 ? (
            <>
              <h2>Total</h2>
              <AmountsToggle />
              <p className="figure">{money(all.cash.plus(all.value))}</p>
            </>
          ) : (
            <div className="empty">
              <h2>Aucun compte pour l’instant</h2>
              <p>Commence par ton livret et ton compte courant : leur solde suffit. Tu ajouteras tes placements le jour où tu en auras.</p>
            </div>
          )}
          <div className="actions">
            <button type="button" onClick={() => setEditing("new")}>
              Ajouter un compte
            </button>
          </div>
        </section>

        {store.accounts.length > 0 && (
          <div className="groups">
            {reserve.length > 0 && (
              <Group pocket="reserve" total={money(totalsOf(reserve).cash)}>
                <ul>
                  {reserve.map((a) => {
                    const last = portfolio.balances.get(a.id);
                    return (
                      <li key={a.id}>
                        <AccountName account={a} onEdit={setEditing} />
                        <div className="amount">
                          {last && <strong>{money(portfolio.accounts.get(a.id)!.cash)}</strong>}
                          {last && !inEuros(a) && <span className="hint">{amountIn(new Decimal(last.amount), last.currency)}</span>}
                          <span className="hint">{last ? `le ${day(last.date)}` : "Solde à renseigner"}</span>
                        </div>
                        {!fed.has(a.id) && (inEuros(a) || last) && (
                          <button type="button" className="link" onClick={() => setBalancing(a)} aria-label={`Mettre à jour le solde de ${a.name}`}>
                            Mettre à jour le solde
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {view && (
                  <details>
                    <summary>Quel livret remplir en premier</summary>
                    <LadderList ladder={savingsLadder(view.plan, view.reserves, view.rules)} advice={store.advice} />
                  </details>
                )}
                {reserve.some((a) => !inEuros(a)) && (
                  <p className="hint">Devises converties au dernier cours de la Banque centrale européenne. Leur valeur en euros bouge : MTM ne les compte pas dans ta sécurité.</p>
                )}
              </Group>
            )}
            {(["long", "court"] as Pocket[]).map((pocket) => {
              const accounts = invested.filter((a) => a.pocket === pocket);
              if (accounts.length === 0) return null;
              const t = totalsOf(accounts);
              return (
                <Group key={pocket} pocket={pocket} total={money(t.cash.plus(t.value))}>
                  <ul>
                    {accounts.map((a) => (
                      <Invested key={a.id} account={a} portfolio={portfolio} store={store} onEdit={setEditing} />
                    ))}
                  </ul>
                </Group>
              );
            })}
            {invested.length > 0 && <Placements totals={totalsOf(invested)} positions={portfolio.positions.filter((p) => invested.some((a) => a.id === p.accountId))} store={store} onTrade={() => setTrading(true)} />}
          </div>
        )}

        <div className="rest">
          <Month store={store} reading={banks.status?.connections.some((c) => c.moves) ?? false} />
          {store.change && banks.status && <SwitchSteps current={store.change} store={store} connections={banks.status.connections} disconnect={banks.disconnect} />}
          <Banks {...banks} switching={store.change !== null} />
          {hasHistory && (
            <p>
              <a href="/historique" onClick={follow}>
                Voir l’historique des opérations
              </a>
            </p>
          )}
          {hidden.length > 0 && (
            <details>
              <summary>Comptes qui ne sont plus suivis</summary>
              <div className="actions">
                {hidden.map((a) => (
                  <button key={a.id} type="button" className="quiet" onClick={() => setEditing(a)}>
                    {a.name}
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
      {balancing && <BalanceForm account={balancing} onClose={() => setBalancing(null)} />}
      {editing && <AccountForm account={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {trading && <OperationForm accounts={invested} assets={knownAssets(store.events)} onClose={() => setTrading(false)} />}
    </>
  );
}

function Group({ pocket, total, children }: { pocket: Pocket; total: string; children: ReactNode }) {
  return (
    <section className={`group dot-${pocket}`}>
      <header>
        <h2>{POCKETS[pocket]}</h2>
        <strong>{total}</strong>
      </header>
      {children}
    </section>
  );
}

function AccountName({ account, onEdit }: { account: Account; onEdit: (a: Account) => void }) {
  return (
    <div className="name">
      <h3>
        <button type="button" onClick={() => onEdit(account)} aria-label={`Modifier ${account.name}`}>
          {account.name}
        </button>
      </h3>
      {account.name !== account.envelope && <span className="hint">{account.envelope}</span>}
    </div>
  );
}

function Invested({ account, portfolio, store, onEdit }: { account: Account; portfolio: Portfolio; store: Snapshot; onEdit: (a: Account) => void }) {
  const t = portfolio.accounts.get(account.id) ?? emptyTotals();
  const positions = portfolio.positions.filter((p) => p.accountId === account.id);
  return (
    <li>
      <AccountName account={account} onEdit={onEdit} />
      <div className="amount">
        <strong>{money(t.cash.plus(t.value))}</strong>
        {!t.cash.isZero() && <span className="hint">dont {money(t.cash)} pas encore investis</span>}
      </div>
      {t.cash.isNegative() && <p className="hint">Il manque sans doute un versement dans l’historique : le compte a dépensé plus qu’il n’a reçu.</p>}
      {positions.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">Titre</th>
              <th scope="col">Quantité</th>
              <th scope="col">Payé</th>
              <th scope="col">Valeur</th>
              <th scope="col">Écart</th>
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => (
              <tr key={p.asset.id}>
                <th scope="row">
                  {p.asset.name}
                  {p.asset.name !== p.asset.id && <small>{p.asset.id}</small>}
                </th>
                <td data-label="Quantité">{quantity(p.quantity)}</td>
                <td data-label="Payé">
                  <span>
                    {money(p.cost)}
                    <small>{money(p.unitCost)} l’un</small>
                  </span>
                </td>
                <td data-label="Valeur">
                  {p.price ? (
                    <span>
                      {money(p.value)}
                      <small>{isManual(store.values, p) ? `saisie le ${day(p.price.day)}` : `${price(p.price.close)} l’un`}</small>
                    </span>
                  ) : (
                    "Pas de cours"
                  )}
                </td>
                <td data-label="Écart">
                  {p.price ? (
                    <span>
                      {gain(p.value.minus(p.cost))}
                      {p.cost.gt(0) && <small>{share(p.value.minus(p.cost).div(p.cost))}</small>}
                    </span>
                  ) : (
                    "–"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {positions.map((p) => (
        <UpdateValue key={p.asset.id} position={p} store={store} />
      ))}
    </li>
  );
}

/** D'où vient la valeur affichée, et pourquoi elle manque parfois. */
function PriceNote({ positions, store }: { positions: Position[]; store: Snapshot }) {
  if (positions.length === 0) return null;
  const days = positions.flatMap((p) => (p.price && !isManual(store.values, p) ? [p.price.day] : [])).sort();
  const names = (list: Position[]) => [...new Set(list.map((p) => p.asset.name))].join(", ");
  const market = store.advice?.market;
  const typed = positions.filter((p) => byHand(p, store.values, market?.unpriced ?? []));
  const coming = positions.filter((p) => !p.price && !typed.includes(p));
  return (
    <>
      {days.length > 0 && (
        <p className="hint">
          Valeur au cours de clôture du {day(days[0]!)}. Elle bouge chaque jour de Bourse : l’écart n’est ni gagné ni perdu tant que tu ne vends pas.
        </p>
      )}
      {typed.length > 0 && (
        <p className="hint">
          Pas de cours public en euros pour {names(typed)}. MTM garde la dernière valeur que tu as saisie, ou à défaut le <Term word="Prix de revient">prix de revient</Term>.
        </p>
      )}
      {coming.length > 0 && (
        <p className="hint">
          {names(coming)} : compté à son <Term word="Prix de revient">prix de revient</Term>{" "}
          {market && !market.configured ? "tant que la clé des cours de Bourse n’est pas en place." : "en attendant son premier cours, le soir d’un jour de Bourse."}
        </p>
      )}
      <p className="hint">MTM demande ces cours à EODHD avec le code de tes titres et du fonds que tu as choisi, jamais avec leur quantité.</p>
    </>
  );
}

function Placements({ totals, positions, store, onTrade }: { totals: ReturnType<typeof emptyTotals>; positions: Position[]; store: Snapshot; onTrade: () => void }) {
  const priced = positions.some((p) => p.price);
  return (
    <section className="placements">
      <h2>Tes placements</h2>
      <dl className="totals">
        <div>
          <dt>Investi</dt>
          <dd>{money(totals.cost)}</dd>
        </div>
        {priced && (
          <div>
            <dt>Écart aujourd’hui</dt>
            <dd>{gain(totals.value.minus(totals.cost))}</dd>
          </div>
        )}
        <div>
          <dt>Gains encaissés</dt>
          <dd>{gain(totals.realized.plus(totals.dividends))}</dd>
        </div>
        <div>
          <dt>Frais payés</dt>
          <dd>{money(totals.fees)}</dd>
        </div>
      </dl>
      <PriceNote positions={positions} store={store} />
      <div className="actions">
        <button type="button" className="quiet" onClick={onTrade}>
          Ajouter une opération
        </button>
      </div>
    </section>
  );
}
