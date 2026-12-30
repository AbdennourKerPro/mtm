import { type Account, type Envelope, ENVELOPES, isReserve, parseAmount } from "@mtm/core";
import { useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { currencyName, POCKETS } from "./format.ts";
import { addBalance, saveAccount } from "./store.ts";

export function AccountForm({ account, envelope: initial = "Livret A", name, openedOn, onClose }: { account?: Account; envelope?: Envelope; name?: string; openedOn?: string; onClose: () => void }) {
  const [envelope, setEnvelope] = useState<Envelope>(account?.envelope ?? initial);
  const [error, setError] = useState("");
  const reserve = isReserve(envelope);
  const pea = envelope === "PEA" || envelope === "PEA-PME";
  return (
    <Dialog title={account ? "Modifier le compte" : "Ajouter un compte"} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const name = String(data.get("name")).trim();
          if (!name) return setError("Donne un nom au compte.");
          const typed = String(data.get("balance") ?? "").trim();
          const balance = typed ? parseAmount(typed) : null;
          if (typed && balance === null) return setError("Le solde doit être un nombre, par exemple 1 250,40.");
          const id = account?.id ?? crypto.randomUUID();
          await saveAccount({
            id,
            name,
            envelope,
            pocket: reserve ? "reserve" : (data.get("pocket") as Account["pocket"]),
            ...(account?.currency ? { currency: account.currency } : {}),
            ...(pea && data.get("openedOn") ? { openedOn: String(data.get("openedOn")) } : {}),
            ...(data.get("hidden") ? { hidden: true } : {}),
          });
          if (balance !== null) await addBalance(id, balance);
          onClose();
        }}
      >
        <Field label="Type de compte">
          <select value={envelope} onChange={(e) => setEnvelope(e.target.value as Envelope)}>
            {ENVELOPES.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </Field>
        <Field label="Nom" hint={`Par exemple : ${envelope} chez ma banque`}>
          <input name="name" defaultValue={account?.name ?? name} maxLength={80} required autoComplete="off" />
        </Field>
        {!account && reserve && (
          <Field label="Solde actuel" hint="Tu pourras le mettre à jour quand tu veux.">
            <input name="balance" inputMode="decimal" autoComplete="off" />
          </Field>
        )}
        {!reserve && (
          <Field label="Pour quand ?" hint={`Dans le doute, choisis « ${POCKETS.long} ».`}>
            <select name="pocket" defaultValue={account?.pocket === "court" ? "court" : "long"}>
              <option value="long">{POCKETS.long}</option>
              <option value="court">{POCKETS.court}</option>
            </select>
          </Field>
        )}
        {pea && (
          <Field label="Premier versement, si tu connais la date" hint="Le compteur de cinq ans du PEA part de ce jour. MTM te préviendra.">
            <input name="openedOn" type="date" defaultValue={account?.openedOn ?? openedOn} max={new Date().toLocaleDateString("sv-SE")} />
          </Field>
        )}
        {account && (
          <label className="check">
            <input type="checkbox" name="hidden" defaultChecked={account.hidden} />
            <span>Ne plus suivre ce compte. Il sort des totaux, son historique est gardé.</span>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="submit">{account ? "Enregistrer le compte" : "Ajouter le compte"}</button>
      </form>
    </Dialog>
  );
}

export function BalanceForm({ account, onClose }: { account: Account; onClose: (saved?: boolean) => void }) {
  const [error, setError] = useState("");
  return (
    <Dialog title={`Solde de ${account.name}`} onClose={() => onClose()}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const amount = parseAmount(String(new FormData(e.currentTarget).get("balance")));
          if (amount === null) return setError("Le solde doit être un nombre, par exemple 1 250,40.");
          await addBalance(account.id, amount);
          onClose(true);
        }}
      >
        <Field label={`Solde affiché par ta banque aujourd’hui${account.currency ? `, en ${currencyName(account.currency)}` : ""}`}>
          <input name="balance" inputMode="decimal" required autoComplete="off" autoFocus />
        </Field>
        {error && <p role="alert">{error}</p>}
        <button type="submit">Mettre à jour le solde</button>
      </form>
    </Dialog>
  );
}
