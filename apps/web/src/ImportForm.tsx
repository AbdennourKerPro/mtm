import { type Account, FIELDS, type Field as Column, guessMapping, importRows, type ImportRow, type Mapping, parseCsv } from "@mtm/core";
import { useEffect, useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { day, operationName } from "./format.ts";
import { addEvents, deviceId } from "./store.ts";

const COLUMN_NAMES: Record<Column, string> = {
  date: "Date",
  type: "Type d’opération",
  assetId: "Code ISIN ou symbole",
  assetName: "Nom du titre",
  quantity: "Quantité",
  price: "Prix unitaire",
  amount: "Montant",
  fees: "Frais",
  currency: "Devise",
  rate: "Taux vers l’euro",
};

/** Beaucoup de relevés français sont encore encodés en Windows-1252. */
async function readText(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function ImportForm({ accounts, existing, onClose }: { accounts: Account[]; existing: Set<string>; onClose: () => void }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [table, setTable] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Mapping>({});
  const [result, setResult] = useState<ImportRow[]>([]);
  const [error, setError] = useState("");
  const [header, ...rows] = table;

  useEffect(() => {
    let current = true;
    void (async () => {
      const context = { accountId, deviceId: await deviceId(), recordedAt: new Date().toISOString() };
      const next = await importRows(table.slice(1), mapping, context);
      if (current) setResult(next);
    })();
    return () => {
      current = false;
    };
  }, [table, mapping, accountId]);

  const valid = result.flatMap((r) => ("event" in r ? [r.event] : []));
  const fresh = valid.filter((e) => !existing.has(e.id));
  const refused = result.flatMap((r) => ("error" in r ? [r] : []));

  return (
    <Dialog title="Importer un relevé" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await addEvents(fresh);
          onClose();
        }}
      >
        <Field label="Compte">
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Relevé au format CSV" hint="Le fichier est lu sur cet appareil. Seules les opérations sont enregistrées.">
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const next = parseCsv(await readText(file));
              setError(next.length < 2 ? "Ce fichier ne contient aucune ligne sous l’en-tête." : "");
              setTable(next.length < 2 ? [] : next);
              setMapping(guessMapping(next[0] ?? []));
            }}
          />
        </Field>
        {error && <p role="alert">{error}</p>}
        {header && (
          <>
            <fieldset>
              <legend>Colonnes du relevé</legend>
              <div className="columns">
                {FIELDS.map((f) => (
                  <Field key={f} label={COLUMN_NAMES[f]}>
                    <select
                      value={mapping[f] ?? ""}
                      onChange={(e) => setMapping({ ...mapping, [f]: e.target.value === "" ? undefined : Number(e.target.value) })}
                    >
                      <option value="">Absente</option>
                      {header.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `Colonne ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </Field>
                ))}
              </div>
            </fieldset>
            <p>
              <strong>
                {fresh.length} sur {rows.length} lignes à importer.
              </strong>
              {valid.length > fresh.length && ` ${valid.length - fresh.length} déjà dans l’historique.`}
              {refused.length > 0 && ` ${refused.length} ${refused.length > 1 ? "illisibles, laissées" : "illisible, laissée"} de côté :`}
            </p>
            {refused.length > 0 && (
              <ul className="refused">
                {refused.slice(0, 20).map((r) => (
                  <li key={r.line}>
                    Ligne {r.line} : {r.error}
                  </li>
                ))}
                {refused.length > 20 && <li>Et {refused.length - 20} autres.</li>}
              </ul>
            )}
            {fresh[0] && (
              <p className="hint">
                Première opération lue : {operationName(fresh[0]).toLowerCase()} du {day(fresh[0].date)}
                {"quantity" in fresh[0].payload &&
                  `, ${fresh[0].payload.quantity.replace(".", ",")} × ${fresh[0].payload.price.replace(".", ",")} ${fresh[0].payload.currency}`}
                {"amount" in fresh[0].payload && `, ${fresh[0].payload.amount.replace(".", ",")} ${fresh[0].payload.currency}`}.
              </p>
            )}
            <button type="submit" disabled={fresh.length === 0}>
              Importer {fresh.length} {fresh.length > 1 ? "opérations" : "opération"}
            </button>
          </>
        )}
      </form>
    </Dialog>
  );
}
