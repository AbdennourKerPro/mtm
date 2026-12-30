import { type BankConnection, type BankStatus, canConvert } from "@mtm/core";
import { useState } from "react";
import { ConnectDialog } from "./Connect.tsx";
import { Dialog } from "./Form.tsx";
import { currencyName, day } from "./format.ts";
import { StartSwitch } from "./Switch.tsx";

const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const ERRORS: Record<NonNullable<BankConnection["error"]>, string> = {
  expiré: "Ton accord a pris fin. Renouvelle-le pour que MTM relise tes soldes.",
  limite: "La banque limite les lectures. Prochain essai dans quelques heures.",
  échec: "La dernière lecture a échoué. MTM réessaiera dans quelques heures.",
};

const skippedLabel = (reason: string) =>
  reason === "XXX" ? "compte sans devise précisée" : /^[A-Z]{3}$/.test(reason) ? `compte en ${currencyName(reason)}` : reason;
/** Écartés par une ancienne version : un nouvel accord les ajoute. */
const canAdd = (reason: string) => reason === "XXX" || canConvert(reason);

export function Banks({ status, disconnect, switching }: { status: BankStatus | null; disconnect: (id: string) => Promise<void>; switching: boolean }) {
  const [open, setOpen] = useState<"guide" | "choose" | "switch" | { renew: BankConnection } | { leave: BankConnection } | null>(null);
  const [error, setError] = useState("");
  const outcome = new URLSearchParams(location.search).get("banque");
  if (!status) return null;

  return (
    <section className="banks">
      <h2>Banques connectées</h2>
      {outcome === "refus" && <p role="alert">La connexion a été refusée ou annulée à la banque.</p>}
      {outcome === "erreur" && <p role="alert">La connexion n’a pas abouti. Recommence depuis MTM.</p>}
      {error && <p role="alert">{error}</p>}
      {status.connections.length > 0 && (
        <ul>
          {status.connections.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{c.bank}</strong>
                <span className="hint">
                  {c.fetchedAt ? `Solde lu le ${when.format(new Date(c.fetchedAt))}` : "Pas encore de solde"}. Accord valable jusqu’au{" "}
                  {day(c.validUntil.slice(0, 10))}.
                </span>
                {c.accounts.length === 0 && <span className="issue">La banque n’a donné accès à aucun compte que MTM sait lire.</span>}
                {c.skipped.length > 0 && (
                  <span className="hint">
                    Non suivi : {c.skipped.map(skippedLabel).join(", ")}.{c.skipped.some(canAdd) && " Renouvelle l’accord pour ajouter ce que MTM sait maintenant lire."}
                  </span>
                )}
                {!c.moves && !c.error && <span className="hint">MTM ne lit que tes soldes. Renouvelle l’accord si tu veux qu’il lise aussi tes mouvements.</span>}
                {c.error && <span className="issue">{ERRORS[c.error]}</span>}
              </div>
              <div className="actions">
                <button type="button" className={c.error === "expiré" ? undefined : "link"} onClick={() => setOpen({ renew: c })} aria-label={`Renouveler l’accord avec ${c.bank}`}>
                  Renouveler l’accord
                </button>
                <button type="button" className="link" onClick={() => setOpen({ leave: c })} aria-label={`Déconnecter ${c.bank}`}>
                  Déconnecter
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {status.connections.length === 0 && (
        <p>MTM peut lire tes soldes directement à ta banque. Il ne voit jamais tes identifiants, ne lit tes mouvements que si tu l’acceptes, et ne peut faire aucun paiement.</p>
      )}
      <div className="actions">
        <button type="button" className={status.connections.length > 0 ? "quiet" : undefined} onClick={() => setOpen(status.configured ? "choose" : "guide")}>
          Connecter une banque
        </button>
        {status.connections.length > 0 && !switching && (
          <button type="button" className="link" onClick={() => setOpen("switch")}>
            Je change de banque
          </button>
        )}
      </div>
      {open === "guide" && <Guide callback={status.callback} onClose={() => setOpen(null)} />}
      {open === "choose" && <ConnectDialog moves={false} onClose={() => setOpen(null)} />}
      {open === "switch" && <StartSwitch connections={status.connections} onClose={() => setOpen(null)} />}
      {open && typeof open === "object" && "renew" in open && <ConnectDialog bank={open.renew.bank} moves={open.renew.moves} onClose={() => setOpen(null)} />}
      {open && typeof open === "object" && "leave" in open && (
        <Dialog title={`Déconnecter ${open.leave.bank} ?`} onClose={() => setOpen(null)}>
          <p>
            MTM ne lira plus tes soldes{open.leave.moves ? " et effacera les mouvements lus dans cette banque" : ""}. Tes comptes et l’historique de leurs soldes restent, et tu pourras les mettre à jour à la main.
          </p>
          <button
            type="button"
            onClick={() => {
              disconnect(open.leave.id).catch((e: Error) => setError(e.message));
              setOpen(null);
            }}
          >
            Déconnecter
          </button>
        </Dialog>
      )}
    </section>
  );
}

function Guide({ callback, onClose }: { callback: string; onClose: () => void }) {
  return (
    <Dialog title="Préparer la connexion" onClose={onClose}>
      <p>À faire une seule fois. Enable Banking est l’intermédiaire qui parle aux banques. Son accès est gratuit pour lire ses propres comptes.</p>
      <ol className="guide">
        <li>
          Crée un compte sur{" "}
          <a href="https://enablebanking.com/cp/applications" target="_blank" rel="noreferrer">
            enablebanking.com
          </a>{" "}
          et ajoute une application en mode Production.
        </li>
        <li>
          Donne cette adresse de retour : <code>{callback}</code>
        </li>
        <li>Laisse le site générer la clé privée. Un fichier .pem se télécharge : garde-le secret et ne l’envoie à personne.</li>
        <li>Choisis « Activate by linking accounts » et relie chacun de tes comptes.</li>
        <li>
          Dans{" "}
          <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">
            Cloudflare
          </a>
          , ouvre Workers &amp; Pages, mtm, Settings, Variables and Secrets, puis ajoute deux variables de type Secret : <code>ENABLE_BANKING_APP_ID</code> avec l’identifiant de l’application et{" "}
          <code>ENABLE_BANKING_KEY</code> avec le contenu du fichier .pem.
        </li>
        <li>Reviens ici et connecte ta banque.</li>
      </ol>
    </Dialog>
  );
}
