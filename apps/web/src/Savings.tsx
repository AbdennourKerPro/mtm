import { bookPhrase, type Ladder } from "@mtm/core";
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

/** Au-delà des plafonds : des familles à comprendre, sans en classer une. */
const Beyond = ({ amount }: { amount: number }) => <p>{round(amount)} dépassent les plafonds.</p>;
