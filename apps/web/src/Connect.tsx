import type { BankChoice } from "@mtm/core";
import { useEffect, useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { fetchChoices, startConnection } from "./useBanks.ts";

/** Avant de partir chez la banque : ce que MTM pourra lire. Sans `bank`, on choisit d'abord laquelle. */
export function ConnectDialog({ bank, moves, onClose }: { bank?: string; moves: boolean; onClose: () => void }) {
  const [banks, setBanks] = useState<BankChoice[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!bank) fetchChoices().then(setBanks, (e: Error) => setError(e.message));
  }, [bank]);
  return (
    <Dialog title={bank ? `Ton accord avec ${bank}` : "Connecter une banque"} onClose={onClose}>
      {error && <p role="alert">{error}</p>}
      {!bank && !banks && !error && <p>Chargement des banques</p>}
      {(bank || banks) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            setError("");
            setBusy(true);
            startConnection(bank ?? String(data.get("bank")), data.has("moves")).catch((failure: Error) => {
              setError(failure.message);
              setBusy(false);
            });
          }}
        >
          {banks && (
            <Field label="Banque">
              <select name="bank" defaultValue={banks.find((b) => b.name === "LCL")?.name}>
                {banks.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
                    {b.beta ? " (en test)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <label className="check">
            <input type="checkbox" name="moves" defaultChecked={moves} />
            <span>
              Lire aussi mes mouvements
              <small>MTM saura quand ta paie arrive, si ton virement d’épargne est fait et quels prélèvements reviennent chaque mois.</small>
            </span>
          </label>
          <p className="hint">
            Le détail de tes mouvements reste dans MTM. Claude n’en reçoit que des totaux par mois, arrondis à la dizaine d’euros. Sans cette case, MTM ne lit que tes soldes, et il efface les mouvements déjà lus dans cette
            banque.
          </p>
          <p className="hint">Tu donneras ton accord sur le site de la banque, pour six mois au plus. MTM ne peut faire aucun paiement.</p>
          <button type="submit" disabled={busy}>
            Aller à la banque
          </button>
        </form>
      )}
    </Dialog>
  );
}
