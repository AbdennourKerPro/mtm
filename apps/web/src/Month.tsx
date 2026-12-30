import { type FlowView, longAccount, NOT_SAVINGS, OTHER_SAVINGS, savingTargets, type SortedMove, unknownTransfer } from "@mtm/core";
import { useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { accountName, day, monthOf, price, round } from "./format.ts";
import { saveMoveRule, type Snapshot } from "./store.ts";

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
const dayOfMonth = (date: string) => `vers le ${Number(date.slice(8)) === 1 ? "1er" : Number(date.slice(8))}`;

/** Le mois en cours, vu par les mouvements : ce qui entre, ce qui sort, ce qui est mis de côté. */
export function Month({ store, reading }: { store: Snapshot; reading: boolean }) {
  const [open, setOpen] = useState(false);
  const flows = store.advice?.flows ?? null;
  if (!flows)
    return reading ? (
      <section className="month">
        <h2>Ce mois-ci</h2>
        <p className="hint">MTM lit tes mouvements pour la première fois. Ils apparaîtront ici dans l’heure.</p>
      </section>
    ) : null;

  const now = flows.months.at(-1)!;
  const before = flows.months.slice(0, -1).toReversed();
  const current = now.month === new Date().toLocaleDateString("sv-SE").slice(0, 7);
  const unknown = unknownTransfer(flows, store.choices, store.accounts);
  const pea = longAccount(store.accounts);
  const total = flows.regulars.reduce((sum, r) => sum + r.amount, 0);
  return (
    <section className="month">
      <h2>{current ? "Ce mois-ci" : `En ${monthOf(`${now.month}-01`)}`}</h2>
      {unknown && pea && (
        <div className="doubt">
          <p>
            Ton virement de {price(-unknown.amount)} vers {unknown.name}, le {day(unknown.day)}, c’est un versement sur {pea.name} ?
          </p>
          <div className="actions">
            <button type="button" onClick={() => void saveMoveRule(unknown.key, pea.id)}>
              Oui
            </button>
            <button type="button" className="quiet" onClick={() => void saveMoveRule(unknown.key, NOT_SAVINGS)}>
              Non
            </button>
          </div>
        </div>
      )}
      <dl className="totals">
        <div>
          <dt>Entré</dt>
          <dd>{price(now.in)}</dd>
        </div>
        <div>
          <dt>Sorti</dt>
          <dd>{price(now.out)}</dd>
        </div>
        <div>
          <dt>{now.saved < 0 ? "Repris sur l’épargne" : "Mis de côté"}</dt>
          <dd>{price(Math.abs(now.saved))}</dd>
        </div>
      </dl>
      <p className="hint">
        {flows.since > `${now.month}-05` ? `Mouvements connus depuis le ${day(flows.since)}. ` : ""}Lus le {day(flows.readOn)}. Un virement entre tes comptes courants n’est pas compté.
        {flows.pay && flows.pay.next >= flows.readOn && ` Prochaine paie attendue vers le ${day(flows.pay.next)}.`}
      </p>
      {flows.regulars.length > 0 && (
        <details>
          <summary>
            {plural(flows.regulars.length, "paiement régulier", "paiements réguliers")}, {round(total)} par mois
          </summary>
          <ul className="moves">
            {flows.regulars.map((r) => (
              <li key={`${r.account}${r.key}${r.first}`}>
                <div>
                  <span>{r.name}</span>
                  <small>{dayOfMonth(r.next)}</small>
                </div>
                <strong>{price(r.amount)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
      {before.length > 0 && (
        <details>
          <summary>Mois précédents</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Mois</th>
                <th scope="col">Entré</th>
                <th scope="col">Sorti</th>
                <th scope="col">Mis de côté</th>
              </tr>
            </thead>
            <tbody>
              {before.map((m) => (
                <tr key={m.month}>
                  <th scope="row">
                    {monthOf(`${m.month}-01`)}
                    {!flows.complete.includes(m.month) && <small>Incomplet</small>}
                  </th>
                  <td data-label="Entré">{round(m.in)}</td>
                  <td data-label="Sorti">{round(m.out)}</td>
                  <td data-label="Mis de côté">{round(m.saved)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <div className="actions">
        <button type="button" className="quiet" onClick={() => setOpen(true)}>
          Vérifier les mouvements
        </button>
      </div>
      {open && <Moves flows={flows} store={store} onClose={() => setOpen(false)} />}
    </section>
  );
}

function Moves({ flows, store, onClose }: { flows: FlowView; store: Snapshot; onClose: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const idOf = (m: SortedMove) => `${m.account}|${m.id}`;
  const note = (m: SortedMove) => {
    if (m.nature === "interne") return "Entre tes comptes";
    if (m.nature === "épargne") return m.target ? `${m.amount < 0 ? "Mis de côté sur" : "Repris sur"} ${accountName(store.allAccounts, m.target)}` : "Épargne";
    return null;
  };
  return (
    <Dialog title="Tes mouvements" onClose={onClose}>
      <p className="hint">Les 45 derniers jours. Si un virement vers ton épargne est compté comme une dépense, touche son nom pour le corriger.</p>
      <ul className="moves">
        {flows.moves.map((m) => (
          <li key={idOf(m)}>
            <div>
              {m.nature === "interne" || !m.key ? (
                <span>{m.name}</span>
              ) : (
                <button type="button" aria-expanded={editing === idOf(m)} onClick={() => setEditing(editing === idOf(m) ? null : idOf(m))}>
                  {m.name}
                </button>
              )}
              <small>
                {day(m.day)}
                {note(m) && `. ${note(m)}`}
              </small>
            </div>
            <strong>{price(m.amount)}</strong>
            {editing === idOf(m) && (
              <Field label="Ce mouvement est" hint={`MTM fera pareil pour tous les mouvements « ${m.name} ».`}>
                <select
                  value={m.nature === "épargne" ? (m.target ?? OTHER_SAVINGS) : NOT_SAVINGS}
                  onChange={(e) => {
                    setEditing(null);
                    void saveMoveRule(m.key, e.target.value);
                  }}
                >
                  <option value={NOT_SAVINGS}>{m.amount < 0 ? "une dépense" : "un revenu"}</option>
                  {savingTargets(store.accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      de l’épargne : {a.name}
                    </option>
                  ))}
                  <option value={OTHER_SAVINGS}>de l’épargne, sur un autre compte</option>
                </select>
              </Field>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
