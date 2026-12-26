import { type Account, computePortfolio, emptyTotals, type Pocket } from "@mtm/core";
import { useMemo, useState } from "react";
import { AccountForm } from "./AccountForm.tsx";
import { gain, money, POCKETS, quantity } from "./format.ts";
import type { Snapshot } from "./store.ts";

export function Portfolio({ store }: { store: Snapshot }) {
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  const portfolio = useMemo(() => computePortfolio(store.events), [store.events]);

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
          <p>Ajoute tes comptes ici, puis saisis ou importe tes opérations dans le journal. Tes positions se calculeront toutes seules.</p>
        </section>
      )}
      {portfolio.issues.length > 0 && (
        <p className="issue" role="status">
          {portfolio.issues.length} {portfolio.issues.length > 1 ? "opérations n’ont pas pu être comptées" : "opération n’a pas pu être comptée"}. Le
          détail est dans le journal.
        </p>
      )}
      {(["court", "long"] as Pocket[]).map((pocket) => {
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
                      <dt>Plus-values réalisées</dt>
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
      {editing && <AccountForm account={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
