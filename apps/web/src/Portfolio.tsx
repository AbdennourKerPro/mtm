import { type Account, computePortfolio, emptyTotals, type Pocket, sumTotals } from "@mtm/core";
import { useMemo, useState } from "react";
import { AccountForm, BalanceForm } from "./AccountForm.tsx";
import { Banks } from "./Banks.tsx";
import type { useBanks } from "./useBanks.ts";
import { day, gain, money, POCKETS, quantity } from "./format.ts";
import { Term } from "./Lexicon.tsx";
import type { Snapshot } from "./store.ts";

export function Portfolio({ store, banks }: { store: Snapshot; banks: ReturnType<typeof useBanks> }) {
  const [balancing, setBalancing] = useState<Account | null>(null);
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  const portfolio = useMemo(() => computePortfolio(store.events), [store.events]);

  const reserve = store.accounts.filter((a) => a.pocket === "reserve");
  const hidden = store.allAccounts.filter((a) => a.hidden);

  return (
    <>
      <div className="actions">
        <button type="button" onClick={() => setEditing("new")}>
          Ajouter un compte
        </button>
      </div>
      {store.accounts.length === 0 && (
        <section className="empty">
          <h2>Aucun compte pour l’instant</h2>
          <p>Commence par ton livret et ton compte courant : leur solde suffit. Tu ajouteras tes placements le jour où tu en auras.</p>
        </section>
      )}
      {portfolio.issues.length > 0 && (
        <p className="issue" role="status">
          {portfolio.issues.length} {portfolio.issues.length > 1 ? "opérations n’ont pas pu être comptées" : "opération n’a pas pu être comptée"}. Le
          détail est dans le journal.
        </p>
      )}
      {reserve.length > 0 && (
        <section className="holdings holdings-reserve">
          <h2>{POCKETS.reserve}</h2>
          <article>
            <ul>
              {reserve.map((a) => {
                const date = portfolio.balanceDates.get(a.id);
                return (
                  <li key={a.id}>
                    <div>
                      <h3>{a.name}</h3>
                      <span className="hint">{date ? `Solde du ${day(date)}` : "Solde à renseigner"}</span>
                    </div>
                    <span className="amount">{date ? money(portfolio.accounts.get(a.id)!.cash) : ""}</span>
                    <div className="actions">
                      <button type="button" className="quiet" onClick={() => setBalancing(a)} aria-label={`Mettre à jour le solde de ${a.name}`}>
                        Mettre à jour
                      </button>
                      <button type="button" className="quiet" onClick={() => setEditing(a)} aria-label={`Modifier ${a.name}`}>
                        Modifier
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="sum">
              <span>Total disponible</span>
              <strong>{money(sumTotals(reserve.flatMap((a) => portfolio.accounts.get(a.id) ?? [])).cash)}</strong>
            </p>
          </article>
        </section>
      )}
      {(["long", "court"] as Pocket[]).map((pocket) => {
        const accounts = store.accounts.filter((a) => a.pocket === pocket);
        if (accounts.length === 0) return null;
        return (
          <section key={pocket} className={`holdings holdings-${pocket}`}>
            <h2>{POCKETS[pocket]}</h2>
            {accounts.map((a) => {
              const t = portfolio.accounts.get(a.id) ?? emptyTotals();
              const positions = portfolio.positions.filter((p) => p.accountId === a.id);
              return (
                <article key={a.id}>
                  <header>
                    <h3>{a.name}</h3>
                    <span className="hint">{a.envelope}</span>
                    <button type="button" className="quiet" onClick={() => setEditing(a)} aria-label={`Modifier ${a.name}`}>
                      Modifier
                    </button>
                  </header>
                  {positions.length > 0 && (
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Titre</th>
                          <th scope="col">Quantité</th>
                          <th scope="col">Prix de revient unitaire</th>
                          <th scope="col">Investi</th>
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
                            <td data-label="Prix de revient unitaire">{money(p.unitCost)}</td>
                            <td data-label="Investi">{money(p.cost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <dl className="totals">
                    <div>
                      <dt>Liquidités</dt>
                      <dd>{money(t.cash)}</dd>
                    </div>
                    <div>
                      <dt>Gains réalisés</dt>
                      <dd>{gain(t.realized)}</dd>
                    </div>
                    <div>
                      <dt>Dividendes</dt>
                      <dd>{money(t.dividends)}</dd>
                    </div>
                    <div>
                      <dt>Frais payés</dt>
                      <dd>{money(t.fees)}</dd>
                    </div>
                  </dl>
                  {t.cash.isNegative() && (
                    <p className="hint">Les liquidités sont négatives : il manque sans doute un versement dans le journal.</p>
                  )}
                </article>
              );
            })}
          </section>
        );
      })}
      {store.accounts.some((a) => a.pocket !== "reserve") && (
        <p className="hint">
          Le <Term word="Prix de revient">prix de revient</Term> est ce que tes titres t’ont coûté en moyenne, frais compris.
        </p>
      )}
      <Banks {...banks} />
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
      {balancing && <BalanceForm account={balancing} onClose={() => setBalancing(null)} />}
      {editing && <AccountForm account={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
