import { type BankChoice, type BankConnection, type BankSwitch, computePortfolio, switchMoves, type SwitchStepId, switchSteps, type SwitchTask } from "@mtm/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ConnectDialog } from "./Connect.tsx";
import { Dialog, Field } from "./Form.tsx";
import { saveAccount, saveSwitch, type Snapshot } from "./store.ts";
import { fetchChoices } from "./useBanks.ts";

const LINKING = "https://enablebanking.com/cp/applications";
const MOVING = "https://www.economie.gouv.fr/particuliers/gerer-mon-argent/gerer-mon-budget-et-mon-epargne/comment-changer-de-banque";

/** Choisir la banque qu'on quitte et la nouvelle. */
export function StartSwitch({ connections, onClose }: { connections: BankConnection[]; onClose: () => void }) {
  const [banks, setBanks] = useState<BankChoice[] | null>(null);
  const [from, setFrom] = useState(connections[0]!.bank);
  const [error, setError] = useState("");
  useEffect(() => {
    fetchChoices().then(setBanks, (e: Error) => setError(e.message));
  }, []);
  return (
    <Dialog title="Je change de banque" onClose={onClose}>
      <p>MTM suit le passage avec toi, étape par étape. Il ne prévient aucune banque et ne déplace pas ton argent.</p>
      {error && <p role="alert">{error}</p>}
      {!banks && !error && <p>Chargement des banques</p>}
      {banks && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const to = String(new FormData(e.currentTarget).get("to"));
            await saveSwitch({ from, to, accounts: connections.find((c) => c.bank === from)?.accounts ?? [], done: [] });
            onClose();
          }}
        >
          <Field label="Banque que tu quittes">
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              {connections.map((c) => (
                <option key={c.id}>{c.bank}</option>
              ))}
            </select>
          </Field>
          <Field label="Nouvelle banque">
            <select name="to" required defaultValue="">
              <option value="" disabled>
                Choisis une banque
              </option>
              {banks
                .filter((b) => b.name !== from)
                .map((b) => (
                  <option key={b.name}>{b.name}</option>
                ))}
            </select>
          </Field>
          <button type="submit">Commencer le suivi</button>
        </form>
      )}
    </Dialog>
  );
}

export function SwitchSteps({ current, store, connections, disconnect }: { current: BankSwitch; store: Snapshot; connections: BankConnection[]; disconnect: (id: string) => Promise<void> }) {
  const [ending, setEnding] = useState<"connect" | "stop" | "forget" | null>(null);
  const [error, setError] = useState("");
  const { from, to } = current;
  const steps = useMemo(() => switchSteps(current, connections, store.accounts, computePortfolio(store.events)), [current, connections, store.accounts, store.events]);
  const now = steps.find((s) => !s.done)!;
  const flows = store.advice?.flows ?? null;
  const seen = flows && connections.some((c) => c.moves && (c.bank === from || c.bank === to)) ? switchMoves(current, connections, flows) : null;
  const tick = (task: SwitchTask, on: boolean) => void saveSwitch({ ...current, done: on ? [...current.done, task] : current.done.filter((t) => t !== task) });

  const texts: Record<SwitchStepId, { title: string; text: ReactNode; action?: ReactNode }> = {
    connecter: {
      title: `Connecter ${to} à MTM`,
      text: (
        <>
          Relie d’abord tes nouveaux comptes à ton application dans l’
          <a href={LINKING} target="_blank" rel="noreferrer">
            espace Enable Banking
          </a>
          , comme la première fois. Garde {from} connectée pendant le passage.
        </>
      ),
      action: (
        <button type="button" onClick={() => setEnding("connect")}>
          Connecter {to}
        </button>
      ),
    },
    mouvements: {
      title: "Faire suivre ta paie et tes prélèvements",
      text: (
        <>
          Demande l’
          <a href={MOVING} target="_blank" rel="noreferrer">
            aide à la mobilité bancaire
          </a>{" "}
          à {to}. C’est gratuit, et elle prévient à ta place ceux qui te versent ou te prélèvent de l’argent. Compte 22 jours ouvrés au plus.
          {seen && seen.left.length > 0 && ` Encore payés depuis ${from} : ${seen.left.map((r) => r.name).join(", ")}.`}
          {seen?.payArrived && ` Ta paie arrive déjà chez ${to}.`}
        </>
      ),
      action: (
        <button type="button" onClick={() => tick("mouvements", true)}>
          C’est fait
        </button>
      ),
    },
    epargne: {
      title: "Décider pour tes livrets",
      text: (
        <>
          Un Livret A ou un LDDS{" "}
          <a href={MOVING} target="_blank" rel="noreferrer">
            ne se transfère pas
          </a>{" "}
          : pour en changer, ferme l’ancien avant d’en ouvrir un autre. Un LEP se transfère, parfois avec des frais. Tu peux aussi les laisser où ils sont.
        </>
      ),
      action: (
        <button type="button" onClick={() => tick("epargne", true)}>
          C’est décidé
        </button>
      ),
    },
    vider: {
      title: `Vider tes comptes ${from}`,
      text: `Attends que tous tes prélèvements passent par ${to}, puis vire ce qui reste. MTM valide l’étape quand le solde lu est à zéro.`,
    },
    arreter: {
      title: `Ne plus suivre ${from}`,
      text: `Tes comptes ${from} sortent des totaux et leur historique est gardé. Pour les fermer pour de bon, adresse-toi à ${from}.`,
      action: (
        <button type="button" onClick={() => setEnding("stop")}>
          Ne plus suivre {from}
        </button>
      ),
    },
  };

  const stop = async () => {
    const connection = connections.find((c) => c.bank === from);
    if (connection) await disconnect(connection.id);
    for (const a of store.accounts.filter((x) => current.accounts.includes(x.id))) await saveAccount({ ...a, hidden: true });
    await saveSwitch(null);
  };

  return (
    <section className="log switch">
      <h2>
        De {from} à {to}
      </h2>
      <ol>
        {steps.map((s) => {
          const { title, text, action } = texts[s.id];
          const manual = s.id === "mouvements" || s.id === "epargne" ? s.id : null;
          return (
            <li key={s.id} className={s === now ? "todo" : s.done ? "verified" : undefined} aria-current={s === now ? "step" : undefined}>
              <h3>{title}</h3>
              {s === now && <p>{text}</p>}
              {s === now && action && <div className="actions">{action}</div>}
              {s.done && (
                <p className="date">
                  {manual ? "Fait" : "Vérifié par MTM"}
                  {manual && (
                    <button type="button" className="link" onClick={() => tick(manual, false)} aria-label={`Annuler : ${title}`}>
                      Annuler
                    </button>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" className="link" onClick={() => setEnding("forget")}>
          Abandonner ce suivi
        </button>
      </div>
      {ending === "connect" && <ConnectDialog bank={to} moves={connections.find((c) => c.bank === from)?.moves ?? false} onClose={() => setEnding(null)} />}
      {ending === "stop" && (
        <Dialog title={`Ne plus suivre ${from} ?`} onClose={() => setEnding(null)}>
          <p>MTM se déconnecte de {from} et sort ses comptes des totaux. Leur historique est gardé, et tu peux les remettre depuis « Comptes qui ne sont plus suivis ».</p>
          <button
            type="button"
            onClick={() => {
              setEnding(null);
              stop().catch((e: Error) => setError(e.message));
            }}
          >
            Ne plus suivre {from}
          </button>
        </Dialog>
      )}
      {ending === "forget" && (
        <Dialog title="Abandonner ce suivi ?" onClose={() => setEnding(null)}>
          <p>Les étapes disparaissent de cet écran. Tes comptes et tes banques connectées ne changent pas.</p>
          <button type="button" onClick={() => void saveSwitch(null)}>
            Abandonner le suivi
          </button>
        </Dialog>
      )}
    </section>
  );
}
