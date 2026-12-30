import { bookPhrase, type Ladder } from "@mtm/core";
import { Source } from "./Advice.tsx";
import { percent, round } from "./format.ts";
import { Term } from "./Lexicon.tsx";
import { follow } from "./router.ts";

const PAGES = { LEP: "F2367", "Livret A": "F2365", LDDS: "F2368" } as const;

/** Chaque livret dans l'ordre où le remplir, avec ce qu'il porte et ce qui peut encore y entrer. */
export function LadderList({ ladder }: { ladder: Ladder }) {
  const next = bookPhrase(ladder);
  return (
    <div className="ladder">
      <ol>
        {ladder.rungs.map((r) => (
          <li key={r.envelope} className={r.envelope === ladder.next ? "chosen" : undefined}>
            <div>
              <h3>{r.envelope}</h3>
              <strong>{r.open ? round(r.held) : "Pas encore ouvert"}</strong>
            </div>
            {r.ceiling === null ? (
              <p className="hint">MTM ne connaît pas son taux. Compare-le à celui des autres : ses intérêts sont en général imposés.</p>
            ) : (
              <>
                <progress value={Math.min(r.held, r.ceiling)} max={r.ceiling} aria-label={`${r.envelope}, rempli`} />
                <p className="hint">
                  {percent(r.rate!)} par an, jusqu’à {round(r.ceiling)}. {r.target > 0 ? `Avec ta réserve complète : ${round(r.target)}.` : "Pas utile pour ta réserve d’aujourd’hui."}
                </p>
              </>
            )}
            {r.envelope === ladder.next && <p>Le prochain euro va ici.</p>}
          </li>
        ))}
      </ol>
      {!next && <p>Tes livrets garantis sont pleins.</p>}
      {ladder.move && (
        <p>
          Tu peux aussi déplacer {round(ladder.move.amount)} de ton {ladder.move.from} vers ton {ladder.move.to} : environ {round(ladder.move.yearly)} de plus par an, au taux d’aujourd’hui.
        </p>
      )}
      {ladder.beyond > 0 && <Beyond amount={ladder.beyond} />}
      <p className="hint">
        Un seul livret de chaque sorte par personne. Un versement commence à rapporter le 1er ou le 16 qui suit. Ces intérêts ne sont pas imposés. Règles :{" "}
        {ladder.rungs.flatMap((r) =>
          r.envelope === "Autre livret"
            ? []
            : [
                <a key={r.envelope} href={`https://www.service-public.gouv.fr/particuliers/vosdroits/${PAGES[r.envelope]}`} target="_blank" rel="noreferrer">
                  {r.envelope}
                </a>,
                " ",
              ],
        )}
      </p>
      <p className="hint">
        Un <Term word="Livret A">Livret A</Term> ne se transfère pas d’une banque à l’autre : il se ferme, puis se rouvre. « Je change de banque », dans tes{" "}
        <a href="/comptes" onClick={follow}>
          comptes
        </a>
        , te guide.
      </p>
    </div>
  );
}

/** Relevé le 31 décembre 2026. Des familles à comprendre, sans en classer une. */
const FAMILIES = [
  { name: "Compte à terme", text: "Tu bloques une somme pour une durée fixée. S’il est à taux fixe, tu connais le gain d’avance. En sortant avant, tu perds une partie des intérêts. Ils sont imposés.", url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F2372" },
  { name: "Livret bancaire ordinaire", text: "La banque fixe son taux et peut le changer. Les intérêts sont imposés.", url: "https://www.lafinancepourtous.com/pratique/placements/epargne-disponible-non-reglementee/livrets-bancaires-et-super-livrets/" },
  { name: "Fonds en euros d’une assurance vie", text: "Le capital est en général garanti, hors frais de gestion : lis le contrat. L’argent peut mettre jusqu’à deux mois à revenir, donc il ne remplace pas la réserve.", url: "https://www.abe-infoservice.fr/fr/assurance/assurance-vie/que-faut-il-savoir-si-vous-avez-conclu-un-contrat-dassurance-vie" },
];
function Beyond({ amount }: { amount: number }) {
  return (
    <details>
      <summary>Où mettre les {round(amount)} qui dépassent</summary>
      <dl>
        {FAMILIES.map((f) => (
          <div key={f.name}>
            <dt>{f.name}</dt>
            <dd>
              {f.text} <Source url={f.url} readOn="2026-12-31" />
            </dd>
          </div>
        ))}
      </dl>
      <p className="hint">
        Dans une même banque, comptes et livrets ordinaires sont garantis jusqu’à 100 000 € au total. MTM ne classe pas ces solutions : compare le taux après impôt et la durée de blocage.
      </p>
    </details>
  );
}
