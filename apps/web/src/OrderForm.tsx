import { ACTIVE, type Broken, checkOrder, engaged, exitOn, isOpen, type Order, parseAmount, type Paper, REFERENCE, SECURITIES, securityName, trackedAssets, type Trade } from "@mtm/core";
import { useEffect, useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { day, percent, price, round } from "./format.ts";
import { saveOrder } from "./store.ts";

export const RULE_TEXT: Record<Broken, string> = {
  perte: `Plus de ${percent(ACTIVE.maxLoss * 100)} du portefeuille risqué sur un seul ordre.`,
  taille: `Plus de ${percent(ACTIVE.maxWeight * 100)} du portefeuille sur un seul titre.`,
};
const amount = (v: string) => Number(parseAmount(v) ?? Number.NaN);

type Quote = { state: "attente" } | { state: "prêt"; day: string; close: number } | { state: "erreur"; message: string };

function useQuote(asset: string): Quote | null {
  const [quote, setQuote] = useState<{ asset: string; quote: Quote } | null>(null);
  useEffect(() => {
    if (!asset) return;
    const abort = new AbortController();
    fetch(`/api/prices/${asset}`, { redirect: "manual", signal: abort.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as [string, number][] | { error?: string } | null;
        const last = Array.isArray(body) ? body.at(-1) : undefined;
        if (last) setQuote({ asset, quote: { state: "prêt", day: last[0], close: last[1] } });
        else setQuote({ asset, quote: { state: "erreur", message: (body && !Array.isArray(body) && body.error) || "Le cours n’a pas pu être lu. Recharge la page, puis réessaie." } });
      })
      .catch(() => !abort.signal.aborted && setQuote({ asset, quote: { state: "erreur", message: "Tu es hors connexion. Passer un ordre demande le dernier cours." } }));
    return () => abort.abort();
  }, [asset]);
  return !asset ? null : quote?.asset === asset ? quote.quote : { state: "attente" };
}

export function OrderForm({ paper, trades, onClose }: { paper: Paper; trades: Trade[]; onClose: () => void }) {
  const [asset, setAsset] = useState("");
  const [kind, setKind] = useState<Order["kind"]>("marché");
  const [limit, setLimit] = useState("");
  const [quantity, setQuantity] = useState("");
  const [exit, setExit] = useState("");
  const [error, setError] = useState("");
  const quote = useQuote(asset);

  const close = quote?.state === "prêt" ? quote.close : Number.NaN;
  const buyAt = kind === "limite" ? amount(limit) : close;
  const stop = amount(exit);
  const wanted = Number(quantity);
  const known = buyAt > 0 && stop > 0 && stop < buyAt;
  const held = known ? engaged(trades, asset, close) : 0;
  // Le plus grand ordre qui respecte les deux règles.
  const largest = known ? Math.max(0, Math.floor(Math.min((paper.value * ACTIVE.maxLoss - 2 * ACTIVE.fee) / (buyAt - stop), (paper.value * ACTIVE.maxWeight - held) / buyAt))) : null;
  const check = known && Number.isInteger(wanted) && wanted > 0 ? checkOrder(wanted, buyAt, stop, paper.value, held) : null;

  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const why = String(data.get("why")).trim();
    if (quote?.state !== "prêt") return setError("Attends que le dernier cours soit affiché.");
    if (kind === "limite" && !(buyAt > 0)) return setError("Écris le cours maximal que tu acceptes de payer.");
    if (!(stop > 0) || stop >= buyAt) return setError("Le cours de sortie doit être plus bas que le cours d’achat.");
    if (!check) return setError("Écris un nombre entier de titres.");
    if (why.length < 10) return setError("Écris ta raison en une phrase au moins.");
    if (check.amount + ACTIVE.fee > paper.cash) return setError(`Il te reste ${round(paper.cash)} fictifs : réduis le nombre de titres.`);
    const tracked = trackedAssets(trades, REFERENCE);
    if (!tracked.includes(asset) && tracked.length >= ACTIVE.tracked) return setError(`MTM suit ${ACTIVE.tracked} titres au plus. Vends une position ou annule un ordre avant d’en ajouter un.`);
    const now = new Date().toISOString();
    await saveOrder({
      id: crypto.randomUUID(),
      asset,
      quantity: wanted,
      kind,
      limit: kind === "limite" ? buyAt : null,
      why,
      horizon: data.get("horizon") as Order["horizon"],
      placedAt: now,
      exits: [{ at: now, price: stop }],
      broken: check.broken,
      sale: null,
    });
    onClose();
  }

  return (
    <Dialog title="Passer un ordre fictif" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <Field label="Titre à acheter">
          <select value={asset} onChange={(e) => setAsset(e.target.value)} required>
            <option value="" disabled>
              Choisir un titre
            </option>
            {(["action", "fonds"] as const).map((k) => (
              <optgroup key={k} label={k === "action" ? "Actions du CAC 40" : "Fonds indiciels"}>
                {SECURITIES.filter((s) => s.kind === k).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        {quote && (
          <p className={quote.state === "erreur" ? "issue" : "hint"} role="status">
            {quote.state === "prêt" ? `Dernière clôture : ${price(quote.close)}, le ${day(quote.day)}.` : quote.state === "attente" ? "Lecture du dernier cours…" : quote.message}
          </p>
        )}
        <Field label="Pourquoi tu achètes" hint="Ce que tu attends, et ce qui te ferait changer d’avis.">
          <textarea name="why" rows={3} maxLength={500} required />
        </Field>
        <div className="pair">
          <Field label="Type d’ordre">
            <select value={kind} onChange={(e) => setKind(e.target.value as Order["kind"])}>
              <option value="marché">Au marché</option>
              <option value="limite">À cours limité</option>
            </select>
          </Field>
          <Field label="Durée prévue">
            <select name="horizon">
              <option value="semaines">Semaines</option>
              <option value="mois">Mois</option>
            </select>
          </Field>
        </div>
        {kind === "limite" && (
          <Field label="Cours maximal, en euros" hint={`L’ordre attend ce cours, ${ACTIVE.orderDays} jours au plus.`}>
            <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} autoComplete="off" required />
          </Field>
        )}
        <div className="pair">
          <Field label="Cours de sortie si tu as tort" hint="Si le titre descend jusque-là, MTM vend.">
            <input inputMode="decimal" value={exit} onChange={(e) => setExit(e.target.value)} autoComplete="off" required />
          </Field>
          <Field label="Nombre de titres" hint={largest === null ? undefined : largest === 0 ? "Un titre de plus dépasse tes règles." : `${largest.toLocaleString("fr-FR")} au plus pour respecter tes règles.`}>
            <input inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoComplete="off" required />
          </Field>
        </div>
        {check && (
          <div role="status">
            <p>
              Environ {round(check.amount)}. {held > 0 ? "Avec ce que tu as déjà engagé, ce titre pèserait" : "Ce titre pèserait"} {percent(Math.round(check.weight * 100))} du portefeuille. Si le cours de sortie est touché, tu perds environ {round(check.loss)} fictifs.
            </p>
            {check.broken.map((b) => (
              <p key={b} className="issue">
                {RULE_TEXT[b]}
              </p>
            ))}
            {check.broken.length > 0 && <p className="hint">Tu peux valider, mais l’ordre comptera comme hors règles.</p>}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="submit">Valider l’ordre fictif</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Une position ou un ordre en attente : sa raison, son cours de sortie, et la vente. */
export function TradeDialog({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const { order, fill } = trade;
  const current = order.exits.at(-1)!.price;
  const [exit, setExit] = useState(String(current).replace(".", ","));
  const [error, setError] = useState("");
  const next = amount(exit);
  const open = isOpen(trade);
  const applied = exitOn(order, "9999-12-31");
  return (
    <Dialog title={securityName(order.asset)} onClose={onClose}>
      <p>
        {order.quantity.toLocaleString("fr-FR")} titres
        {open
          ? `, achetés ${price(fill!.bought!.price)} pièce le ${day(fill!.bought!.day)}.`
          : order.kind === "limite"
            ? `, à ${price(order.limit!)} au plus. L’ordre attend ce cours.`
            : ". L’ordre passera à la prochaine clôture."}
      </p>
      <p className="hint">Ta raison : {order.why}</p>
      {order.sale ? (
        <p>Vente demandée. Elle passera à la prochaine clôture.</p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!(next > 0)) return setError("Écris un cours en euros.");
              if (next !== current) void saveOrder({ ...order, exits: [...order.exits, { at: new Date().toISOString(), price: next }] });
              onClose();
            }}
          >
            <Field label="Cours de sortie si tu as tort" hint={`Aujourd’hui : ${price(applied)}. Un changement vaut à partir de la séance suivante.`}>
              <input inputMode="decimal" value={exit} onChange={(e) => setExit(e.target.value)} autoComplete="off" required />
            </Field>
            {next < current && <p className="issue">Abaisser un cours de sortie, c’est accepter de perdre plus que prévu. L’ordre comptera comme hors règles.</p>}
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              <button type="submit" className="quiet">
                Enregistrer ce cours
              </button>
            </div>
          </form>
          {open ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const why = String(new FormData(e.currentTarget).get("why")).trim();
                void saveOrder({ ...order, sale: { at: new Date().toISOString(), why } });
                onClose();
              }}
            >
              <Field label="Pourquoi tu vends">
                <textarea name="why" rows={2} maxLength={500} required />
              </Field>
              <div className="actions">
                <button type="submit">Vendre à la prochaine clôture</button>
              </div>
            </form>
          ) : (
            <div className="actions">
              <button
                type="button"
                onClick={() => {
                  void saveOrder({ ...order, cancelled: true });
                  onClose();
                }}
              >
                Annuler l’ordre
              </button>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
