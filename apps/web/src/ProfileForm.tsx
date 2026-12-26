import { parseAmount, type Profile } from "@mtm/core";
import { useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { saveProfile } from "./store.ts";

export function ProfileForm({ profile, onClose }: { profile: Profile | null; onClose: () => void }) {
  const [error, setError] = useState("");
  return (
    <Dialog title="Ta situation" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const text = (name: string) => String(data.get(name) ?? "").trim();
          const number = (name: string) => {
            const n = Number(parseAmount(text(name)) ?? Number.NaN);
            return n >= 0 ? n : Number.NaN;
          };
          const income = number("income");
          const expenses = number("expenses");
          if (Number.isNaN(income) || Number.isNaN(expenses)) return setError("Revenus et dépenses doivent être des montants, par exemple 2 400.");
          const tax = text("taxIncome") ? { taxIncome: number("taxIncome"), taxParts: Number(text("taxParts")) } : {};
          if (Number.isNaN(tax.taxIncome ?? 0)) return setError("Le revenu fiscal de référence doit être un montant.");
          await saveProfile({
            income,
            expenses,
            steady: text("steady") === "oui",
            costlyDebt: text("costlyDebt") === "oui",
            horizon: text("horizon") as Profile["horizon"],
            reaction: text("reaction") as Profile["reaction"],
            ...tax,
          });
          onClose();
        }}
      >
        <div className="pair">
          <Field label="Revenus nets par mois">
            <input name="income" inputMode="decimal" defaultValue={profile?.income} required autoComplete="off" />
          </Field>
          <Field label="Dépenses par mois">
            <input name="expenses" inputMode="decimal" defaultValue={profile?.expenses} required autoComplete="off" />
          </Field>
        </div>
        <p className="hint">Compte tout dans les dépenses : loyer, courses, abonnements, loisirs. Une estimation suffit.</p>
        <Field label="Tes revenus sont">
          <select name="steady" defaultValue={profile && !profile.steady ? "non" : "oui"}>
            <option value="oui">Réguliers, par exemple un salaire</option>
            <option value="non">Variables d’un mois à l’autre</option>
          </select>
        </Field>
        <Field label="As-tu un crédit à la consommation ou un découvert fréquent ?">
          <select name="costlyDebt" defaultValue={profile?.costlyDebt ? "oui" : "non"}>
            <option value="non">Non</option>
            <option value="oui">Oui</option>
          </select>
        </Field>
        <Field label="Quand pourrais-tu avoir besoin de l’argent placé ?">
          <select name="horizon" defaultValue={profile?.horizon ?? "long"}>
            <option value="court">Dans moins de 5 ans</option>
            <option value="moyen">Dans 5 à 8 ans</option>
            <option value="long">Dans plus de 8 ans</option>
          </select>
        </Field>
        <Field label="Tes placements perdent 30 % en quelques mois. Que fais-tu ?" hint="C’est déjà arrivé plusieurs fois en Bourse. Réponds franchement.">
          <select name="reaction" defaultValue={profile?.reaction ?? "attendre"}>
            <option value="vendre">Je vends pour limiter les dégâts</option>
            <option value="attendre">J’attends sans rien toucher</option>
            <option value="racheter">J’en profite pour acheter plus</option>
          </select>
        </Field>
        <div className="pair">
          <Field label="Revenu fiscal de référence (facultatif)">
            <input name="taxIncome" inputMode="decimal" defaultValue={profile?.taxIncome} autoComplete="off" />
          </Field>
          <Field label="Nombre de parts">
            <select name="taxParts" defaultValue={profile?.taxParts ?? 1}>
              {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((n) => (
                <option key={n} value={n}>
                  {String(n).replace(".", ",")}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="hint">Ces deux chiffres sont sur ton avis d’imposition. Ils servent à savoir si tu as droit au LEP.</p>
        {error && <p role="alert">{error}</p>}
        <button type="submit">Calculer mon plan</button>
      </form>
    </Dialog>
  );
}
