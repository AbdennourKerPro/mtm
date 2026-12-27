import { activeOperations, type Asset, BANK_DEVICE, computePortfolio, isReserve, type LedgerEvent } from "@mtm/core";
import { Decimal } from "decimal.js";
import { useMemo, useState } from "react";
import { AccountForm } from "./AccountForm.tsx";
import { Dialog } from "./Form.tsx";
import { accountName, amountIn, day, monthOf, operationName, quantity } from "./format.ts";
import { ImportForm } from "./ImportForm.tsx";
import { Term } from "./Lexicon.tsx";
import { OperationForm } from "./OperationForm.tsx";
import { follow } from "./router.ts";
import { addEvents, deviceId, type LocalEvent, type Snapshot } from "./store.ts";

type Operation = Exclude<LocalEvent, { type: "void" }>;

function detail(e: Operation) {
  if (e.type === "split") return `1 pour ${quantity(new Decimal(e.payload.ratio))}`;
  if (e.type === "buy" || e.type === "sell") {
    const { quantity: q, price, currency } = e.payload;
    return `${quantity(new Decimal(q))} × ${amountIn(new Decimal(price), currency)}`;
  }
  return null;
}
function total(e: Operation) {
  if (e.type === "split") return "";
  const p = e.payload;
  if (e.type === "balance") return amountIn(new Decimal(e.payload.amount), e.payload.currency);
  if (!("quantity" in p)) return amountIn(new Decimal(p.amount).times(e.type === "deposit" || e.type === "dividend" ? 1 : -1), p.currency);
  const gross = new Decimal(p.quantity).times(p.price);
  return amountIn(e.type === "buy" ? gross.plus(p.fees).neg() : gross.minus(p.fees), p.currency);
}

function download(store: Snapshot) {
  const content = JSON.stringify({ exportedAt: new Date().toISOString(), accounts: store.allAccounts, profile: store.profile, events: store.events }, null, 2);
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `mtm-historique-${new Date().toLocaleDateString("sv-SE")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Les titres déjà saisis, pour ne pas retaper leur nom. */
export function knownAssets(events: Iterable<LedgerEvent>) {
  const map = new Map<string, Asset>();
  for (const e of activeOperations(events) as Operation[]) if (e.payload.asset) map.set(e.payload.asset.id, e.payload.asset);
  return [...map.values()];
}

export function History({ store }: { store: Snapshot }) {
  const [open, setOpen] = useState<"account" | "operation" | "import" | null>(null);
  const [voiding, setVoiding] = useState<Operation | null>(null);
  // Les soldes relevés par la banque noieraient les opérations : ils se lisent dans les comptes.
  const operations = useMemo(
    () => (activeOperations(store.events) as Operation[]).filter((e) => e.deviceId !== BANK_DEVICE).reverse(),
    [store.events],
  );
  const invested = store.accounts.filter((a) => !isReserve(a.envelope));
  const issues = useMemo(() => new Map(computePortfolio(store.events).issues.map((i) => [i.eventId, i.message])), [store.events]);
  const assets = useMemo(() => knownAssets(store.events), [store.events]);
  const close = () => setOpen(null);
  const months = Map.groupBy(operations, (e) => monthOf(e.date));

  return (
    <>
      {invested.length === 0 ? (
        <section className="empty">
          <h2>Rien à noter avant ton premier placement</h2>
          <p>
            L’historique garde tes achats, ventes et dividendes. Il servira quand tu auras ouvert un <Term word="PEA" /> ou un autre compte de placement. D’ici là,
            suis ton <a href="/long-terme" onClick={follow}>plan</a>.
          </p>
          <div className="actions">
            <button type="button" className="quiet" onClick={() => setOpen("account")}>
              J’ai déjà un compte de placement
            </button>
          </div>
        </section>
      ) : (
        <div className="actions">
          <button type="button" onClick={() => setOpen("operation")}>
            Ajouter une opération
          </button>
          <button type="button" className="quiet" onClick={() => setOpen("import")}>
            Importer un relevé
          </button>
          {operations.length > 0 && (
            <button type="button" className="quiet" onClick={() => download(store)}>
              Exporter l’historique
            </button>
          )}
        </div>
      )}
      {invested.length > 0 && operations.length === 0 && (
        <section className="empty">
          <h2>L’historique est vide</h2>
          <p>Saisis ta première opération ou importe le relevé de ton courtier.</p>
        </section>
      )}
      {[...months].map(([name, list]) => (
        <section key={name} className="month">
          <h2>{name}</h2>
          <ul>
            {list.map((e) => (
              <li key={e.id}>
                <span className="when hint">{day(e.date)}</span>
                <div className="what">
                  <strong>
                    {operationName(e)}
                    {e.payload.asset && ` ${e.payload.asset.name}`}
                  </strong>
                  {detail(e) && <span className="hint">{detail(e)}</span>}
                  {e.payload.note && <span className="hint">{e.payload.note}</span>}
                  {issues.has(e.id) && <span className="issue">{issues.get(e.id)}</span>}
                </div>
                <span className="where hint">{accountName(store.allAccounts, e.payload.accountId)}</span>
                <span className="amount">
                  {total(e)}
                  {e.seq === undefined && <small>En attente d’envoi</small>}
                </span>
                <button type="button" className="link" onClick={() => setVoiding(e)} aria-label={`Annuler : ${operationName(e)} du ${day(e.date)}`}>
                  Annuler
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {open === "account" && <AccountForm envelope="PEA" onClose={close} />}
      {open === "operation" && <OperationForm accounts={invested} assets={assets} onClose={close} />}
      {open === "import" && <ImportForm accounts={invested} existing={new Set(store.events.map((e) => e.id))} onClose={close} />}
      {voiding && <VoidDialog operation={voiding} onClose={() => setVoiding(null)} />}
    </>
  );
}

function VoidDialog({ operation, onClose }: { operation: LedgerEvent; onClose: () => void }) {
  return (
    <Dialog title="Annuler cette opération ?" onClose={onClose}>
      <p>
        {operationName(operation)} du {day(operation.date)} ne comptera plus dans tes positions. L’historique en garde la trace. Pour corriger une
        erreur, annule puis saisis la bonne opération.
      </p>
      <button
        type="button"
        onClick={async () => {
          const now = new Date();
          await addEvents([
            {
              id: crypto.randomUUID(),
              type: "void",
              date: now.toLocaleDateString("sv-SE"),
              recordedAt: now.toISOString(),
              deviceId: await deviceId(),
              payload: { targetId: operation.id },
            },
          ]);
          onClose();
        }}
      >
        Annuler l’opération
      </button>
    </Dialog>
  );
}
