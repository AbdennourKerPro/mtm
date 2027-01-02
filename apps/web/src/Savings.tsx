import { type AdviceBundle, betterCash, bookPhrase, type CashRow, compareCash, type Ladder, PLATFORM_NAMES, taxOn, tiersText } from "@mtm/core";
import { Source } from "./Advice.tsx";
import { percent, round } from "./format.ts";
import { Term } from "./Lexicon.tsx";
import { follow } from "./router.ts";

const PAGES = { LEP: "F2367", "Livret A": "F2365", LDDS: "F2368" } as const;

/** Chaque livret dans l'ordre où le remplir, avec ce qu'il porte et ce qui peut encore y entrer. */
export function LadderList({ ladder, advice }: { ladder: Ladder; advice: AdviceBundle | null }) {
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
      <Paid ladder={ladder} advice={advice} />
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

const safety = ({ offer }: CashRow) => (!offer ? "Garanti par l’État" : offer.guaranteed ? "Garanti jusqu’à 100 000 €" : "Garanti en partie seulement");
const net = (v: number) => percent(Math.round(100 * v) / 100);

/** Les comptes rémunérés à côté des livrets, sur la même somme et impôt déduit. */
function Paid({ ladder, advice }: { ladder: Ladder; advice: AdviceBundle | null }) {
  const facts = advice?.facts ?? [];
  const comparison = advice?.comparison ?? null;
  const { amount, sample, rows } = compareCash(ladder, comparison, facts);
  const better = betterCash(ladder, comparison, facts);
  const { flat, social } = taxOn(facts);
  return (
    <details>
      <summary>Et un compte rémunéré, comme Trade Republic ou Revolut ?</summary>
      <p>
        {better
          ? `Aujourd’hui, l’offre garantie de ${PLATFORM_NAMES[better.offer.id]} rapporterait environ ${round(better.yearly)} de plus par an que ton ${better.envelope}, impôt déduit.`
          : "Leur taux affiché est avant impôt, celui des livrets est net. Aucune offre entièrement garantie ne rapporte nettement plus que tes livrets aujourd’hui. Si cela change, MTM te prévient dans ton carnet."}
      </p>
      <table className="facts">
        <caption>
          {sample ? "Exemple avec" : "Pour"} {round(amount)} pendant un an, impôt déduit
        </caption>
        <thead>
          <tr>
            <th scope="col">Où</th>
            <th scope="col">Taux net</th>
            <th scope="col">Gain</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row">
                {r.name}
                <small>{safety(r)}</small>
              </th>
              <td>{net(r.net)}</td>
              <td>{round(r.yearly)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        {rows.flatMap(({ name, offer }) =>
          offer ? (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {tiersText(offer.tiers)} avant impôt. {offer.how} {offer.stale && "La Banque centrale européenne a changé son taux depuis ce relevé : vérifie celui-ci. "}
                <Source url={offer.source} readOn={offer.readOn} />
              </dd>
            </div>
          ) : (
            []
          ),
        )}
      </dl>
      <p className="hint">
        Impôt compté : {percent(flat)}. Si ton revenu n’est pas imposable, tu peux demander le barème dans ta déclaration : il reste alors {percent(social)}. Ces taux peuvent changer à tout moment, et les offres de bienvenue ne sont pas comptées.
      </p>
    </details>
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
