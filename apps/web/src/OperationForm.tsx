import { type Account, type Asset, InvalidEvent, type OperationType, parseAmount, parseEvent } from "@mtm/core";
import { useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { OPERATION_NAMES } from "./format.ts";
import { addEvents, deviceId } from "./store.ts";

const today = () => new Date().toLocaleDateString("sv-SE");

export function OperationForm(props: { accounts: Account[]; assets: Asset[]; onClose: () => void }) {
  const [type, setType] = useState<OperationType>("buy");
  const [currency, setCurrency] = useState("EUR");
  const [assetId, setAssetId] = useState("");
  const [error, setError] = useState("");
  const trade = type === "buy" || type === "sell";
  const known = props.assets.find((a) => a.id === assetId.trim().toUpperCase());

  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const number = (name: string, fallback = "") => parseAmount(field(name) || fallback) ?? field(name);
    const asset = assetId.trim() ? { id: assetId, name: known?.name ?? (field("assetName") || assetId) } : undefined;
    const common = { accountId: field("accountId"), currency, rate: currency === "EUR" ? "1" : number("rate"), note: field("note"), asset };
    try {
      const event = parseEvent({
        id: crypto.randomUUID(),
        type,
        date: field("date"),
        recordedAt: new Date().toISOString(),
        deviceId: await deviceId(),
        payload: trade
          ? { ...common, quantity: number("quantity"), price: number("price"), fees: number("fees", "0") }
          : type === "split"
            ? { ...common, ratio: number("ratio") }
            : { ...common, amount: number("amount") },
      });
      await addEvents([event]);
      props.onClose();
    } catch (e) {
      if (!(e instanceof InvalidEvent)) throw e;
      setError(`${e.message}.`);
    }
  }

  return (
    <Dialog title="Ajouter une opération" onClose={props.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <div className="pair">
          <Field label="Type">
            <select value={type} onChange={(e) => setType(e.target.value as OperationType)}>
              {Object.entries(OPERATION_NAMES).filter(([value]) => value !== "balance").map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input type="date" name="date" defaultValue={today()} max={today()} required />
          </Field>
        </div>
          <datalist id="assets">
            {props.assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </datalist>
        <Field label="Compte">
          <select name="accountId">
            {props.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        {(trade || type === "split" || type === "dividend") && (
          <div className="pair">
            <Field label="Code ISIN ou symbole">
              <input
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                list="assets"
                required={type !== "dividend"}
                autoComplete="off"
                autoCapitalize="characters"
              />
            </Field>
            <Field label="Nom du titre">
              {known ? <input value={known.name} disabled /> : <input name="assetName" autoComplete="off" />}
            </Field>
          </div>
        )}
        {trade && (
          <div className="pair">
            <Field label="Quantité">
              <input name="quantity" inputMode="decimal" required autoComplete="off" />
            </Field>
            <Field label="Prix unitaire">
              <input name="price" inputMode="decimal" required autoComplete="off" />
            </Field>
          </div>
        )}
        {type === "split" && (
          <Field label="Nouveaux titres pour un ancien" hint="5 si chaque titre a été divisé en cinq.">
            <input name="ratio" inputMode="decimal" required autoComplete="off" />
          </Field>
        )}
        {!trade && type !== "split" && (
          <Field label="Montant">
            <input name="amount" inputMode="decimal" required autoComplete="off" />
          </Field>
        )}
        {type !== "split" && (
          <div className="pair">
            {trade && (
              <Field label="Frais">
                <input name="fees" inputMode="decimal" placeholder="0" autoComplete="off" />
              </Field>
            )}
            <Field label="Devise">
              <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {["EUR", "USD", "GBP", "CHF"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {type !== "split" && currency !== "EUR" && (
          <Field label={`Valeur de 1 ${currency} en euros`} hint="Au taux appliqué par ton courtier ce jour-là.">
            <input name="rate" inputMode="decimal" required autoComplete="off" />
          </Field>
        )}
        <Field label="Note (facultatif)">
          <input name="note" maxLength={1000} autoComplete="off" />
        </Field>
        {error && <p role="alert">{error}</p>}
        <button type="submit">Ajouter l’opération</button>
      </form>
    </Dialog>
  );
}
