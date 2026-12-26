import { type Account, ENVELOPES } from "@mtm/core";
import { useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { POCKETS } from "./format.ts";
import { saveAccount } from "./store.ts";

export function AccountForm({ account, onClose }: { account?: Account; onClose: () => void }) {
  const [error, setError] = useState("");
  return (
    <Dialog title={account ? "Modifier le compte" : "Ajouter un compte"} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const name = String(data.get("name")).trim();
          if (!name) return setError("Donne un nom au compte.");
          await saveAccount({
            id: account?.id ?? crypto.randomUUID(),
            name,
            envelope: data.get("envelope") as Account["envelope"],
            pocket: data.get("pocket") as Account["pocket"],
          });
          onClose();
        }}
      >
        <Field label="Nom" hint="Par exemple : PEA chez mon courtier">
          <input name="name" defaultValue={account?.name} maxLength={80} required autoComplete="off" />
        </Field>
        <Field label="Enveloppe">
          <select name="envelope" defaultValue={account?.envelope}>
            {ENVELOPES.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </Field>
        <Field label="Poche" hint="Le court terme et le long terme sont suivis séparément.">
          <select name="pocket" defaultValue={account?.pocket ?? "long"}>
            <option value="long">{POCKETS.long}</option>
            <option value="court">{POCKETS.court}</option>
          </select>
        </Field>
        {error && <p role="alert">{error}</p>}
        <button type="submit">{account ? "Enregistrer le compte" : "Ajouter le compte"}</button>
      </form>
    </Dialog>
  );
}
