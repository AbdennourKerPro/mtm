import { LEVELS } from "@mtm/core";
import { Term } from "./Lexicon.tsx";
import type { Snapshot } from "./store.ts";

const ABOUT = [
  "Huit leçons courtes, chacune suivie de quelques questions.",
  "Tu passes des ordres avec 10 000 € fictifs, sur les vrais cours de la Bourse de Paris.",
  "Argent réel, au plus 1 % de ce que tu as placé à long terme.",
  "Au plus 2,5 %, après trois mois à respecter tes règles.",
  "Au plus 5 %. C’est la limite, même quand tout va bien.",
];

export function Active(_: { store: Snapshot }) {
  return (
    <div className="layout">
      <section className="empty">
        <h2>Apprends à investir activement, sans risquer ton argent</h2>
        <p>
          Acheter et vendre des actions sur quelques semaines ou quelques mois, ça s’apprend. Tu commences par les bases, puis tu t’entraînes avec de l’argent
          fictif. L’argent réel vient bien après, par petites sommes, et seulement quand ta réserve est prête.
        </p>
        <Warning />
      </section>
      <section className="gates">
        <h2>Les cinq niveaux</h2>
        <ol>
          {LEVELS.map((name, i) => (
            <li key={name}>
              <span>
                <strong>{name}</strong>
                <br />
                <small>{ABOUT[i]}</small>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export const Warning = () => (
  <p className="hint">
    La plupart des particuliers y perdent de l’argent. Sur quatre ans, 89 % de ceux suivis par l’Autorité des marchés financiers ont perdu en{" "}
    <Term word="Trading">trading</Term> sur les devises et les contrats à effet de levier, 10 887 € en moyenne (2009 à 2013,{" "}
    <a href="https://www.moneyvox.fr/bourse/actualites/47908/cfd-forex-10.000-euros-de-perte-moyenne-pour-les-boursicoteurs-francais" target="_blank" rel="noreferrer">
      MoneyVox
    </a>
    ). C’est pour ça que MTM exclut ces produits et plafonne ce que tu peux risquer.
  </p>
);
