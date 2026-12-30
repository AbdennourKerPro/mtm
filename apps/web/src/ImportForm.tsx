import { type Account, FIELDS, type Field as Column, guessMapping, headerIndex, importRows, type ImportRow, type Mapping, type LedgerEvent, parseCsv, reconcile } from "@mtm/core";
import { useEffect, useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { day, operationName } from "./format.ts";
import { addEvents, deviceId, saveChoices, type Snapshot } from "./store.ts";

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

const comma = (v: string) => v.replace(".", ",");
const brief = (e: LedgerEvent) => ("quantity" in e.payload ? `${comma(e.payload.quantity)} × ${comma(e.payload.price)} €, ${comma(e.payload.fees)} € de frais` : "amount" in e.payload ? `${comma(e.payload.amount)} €` : "");

export function ImportForm({ accounts, store, onClose }: { accounts: Account[]; store: Snapshot; onClose: () => void }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [table, setTable] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Mapping>({});
  const [result, setResult] = useState<ImportRow[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [header, ...rows] = table;

  useEffect(() => {
    let current = true;
    void (async () => {
      const context = { accountId, deviceId: await deviceId(), recordedAt: new Date().toISOString(), skipped };
      const next = await importRows(table.slice(1), mapping, context);
      if (current) setResult(next);
    })();
    return () => {
      current = false;
    };
  }, [table, mapping, accountId, skipped]);

  const valid = result.flatMap((r) => ("event" in r ? [r.event] : []));
  const { fresh, same, changed, missing } = reconcile(valid, store.events, new Set(store.events.map((e) => e.id)));
  const count = fresh.length + changed.length;
  const checks = accounts.find((a) => a.id === accountId)?.pocket === "long" && valid.length > 0;
  const refused = result.flatMap((r) => ("error" in r ? [r] : []));

  return (
    <Dialog title="Importer un relevé" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          // Une opération corrigée est annulée, puis remplacée par celle du relevé : l'historique garde les deux.
          const now = new Date();
          const device = await deviceId();
          await addEvents([
            ...changed.map(({ noted }): LedgerEvent => ({ id: crypto.randomUUID(), type: "void", date: now.toLocaleDateString("sv-SE"), recordedAt: now.toISOString(), deviceId: device, payload: { targetId: noted.id } })),
            ...changed.map((c) => c.read),
            ...fresh,
          ]);
          if (checks) await saveChoices({ ...store.choices, statementOn: now.toLocaleDateString("sv-SE") });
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
              const text = await readText(file);
              // Un classeur Excel est une archive : elle commence toujours par ces deux lettres.
              const workbook = text.startsWith("PK");
              const all = workbook ? [] : parseCsv(text);
              const start = headerIndex(all);
              const next = all.slice(start);
              setSkipped(start);
              setCopied(false);
              setError(
                workbook
                  ? "Ce fichier est un classeur Excel. Ouvre-le, puis enregistre-le au format CSV."
                  : next.length < 2
                    ? "Ce fichier ne contient aucune ligne sous l’en-tête."
                    : "",
              );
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
              <p className="hint">Colonnes mal reconnues ? Copie leurs titres et envoie-les à Claude : ils ne contiennent aucun montant.</p>
              <button
                type="button"
                className="link"
                onClick={async () => {
                  await navigator.clipboard.writeText(header.join(" ; "));
                  setCopied(true);
                }}
              >
                {copied ? "Titres copiés" : "Copier les titres des colonnes"}
              </button>
            </fieldset>
            <p>
              <strong>
                {fresh.length} sur {rows.length} lignes à ajouter.
              </strong>
              {same.length > 0 && ` ${same.length} déjà dans l’historique.`}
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
            {changed.length > 0 && (
              <>
                <p>{changed.length > 1 ? `${changed.length} opérations notées à la main seront corrigées` : "Une opération notée à la main sera corrigée"} d’après le relevé :</p>
                <ul className="refused">
                  {changed.map(({ noted, read }) => (
                    <li key={read.id}>
                      {operationName(read)} du {day(read.date)} : {brief(read)} au lieu de {brief(noted)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {missing.length > 0 && (
              <>
                <p>{missing.length > 1 ? `${missing.length} achats ou ventes notés dans MTM ne sont pas` : "Un achat ou une vente noté dans MTM n’est pas"} sur ce relevé. MTM n’y touche pas, vérifie :</p>
                <ul className="refused">
                  {missing.map((e) => (
                    <li key={e.id}>
                      {operationName(e)} du {day(e.date)} : {brief(e)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {fresh[0] && (
              <p className="hint">
                Première opération lue : {operationName(fresh[0]).toLowerCase()} du {day(fresh[0].date)}
                {"quantity" in fresh[0].payload &&
                  `, ${fresh[0].payload.quantity.replace(".", ",")} × ${fresh[0].payload.price.replace(".", ",")} ${fresh[0].payload.currency}`}
                {"amount" in fresh[0].payload && `, ${fresh[0].payload.amount.replace(".", ",")} ${fresh[0].payload.currency}`}.
              </p>
            )}
            <button type="submit" disabled={count === 0 && !checks}>
              {count === 0 && checks ? "Garder ce contrôle" : `Enregistrer ${count} ${count > 1 ? "opérations" : "opération"}`}
            </button>
          </>
        )}
      </form>
    </Dialog>
  );
}
