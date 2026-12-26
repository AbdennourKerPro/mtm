import { Decimal } from "decimal.js";
import { money } from "./format.ts";
import { Term } from "./Lexicon.tsx";

interface Platform {
  name: string;
  /** Coût d'un achat de 500 € par mois, en euros par mois. Null si le PEA n'existe pas. */
  monthly: number | null;
  how: string;
  source: { label: string; url: string };
  /** Vrai si le chiffre vient de la plateforme elle-même, faux s'il vient d'un comparateur. */
  official: boolean;
  date: string;
}

/** Relevé à la main. Mettre à jour `date` à chaque relecture. */
const PLATFORMS: Platform[] = [
  {
    name: "Trade Republic",
    monthly: 0,
    how: "Achats programmés sans frais, dès 10 €. Un achat ponctuel coûte 1 €.",
    source: { label: "vosfinancesperso.fr", url: "https://www.vosfinancesperso.fr/pea/courtiers/trade-republic.html" },
    official: false,
    date: "4 décembre 2026",
  },
  {
    name: "Fortuneo",
    monthly: 0,
    how: "Premier ordre du mois offert jusqu’à 500 € avec l’offre Starter, puis 0,35 %.",
    source: { label: "fortuneo.fr", url: "https://www.fortuneo.fr/bourse/ordre-offert-starter" },
    official: true,
    date: "25 décembre 2026",
  },
  {
    name: "BoursoBank",
    monthly: 1.99,
    how: "Gratuit à l’achat sur une sélection d’ETF Amundi, dès 100 € par ordre. Il faut y ouvrir un compte bancaire.",
    source: { label: "vosfinancesperso.fr", url: "https://www.vosfinancesperso.fr/pea/courtiers/boursobank.html" },
    official: false,
    date: "4 décembre 2026",
  },
  {
    name: "Bourse Direct",
    monthly: 0.99,
    how: "Tarif par ordre jusqu’à 500 €.",
    source: { label: "meilleur-pea.fr", url: "https://www.meilleur-pea.fr/" },
    official: false,
    date: "décembre 2026",
  },
  {
    name: "LCL",
    monthly: 10,
    how: "Bourse Expert : 2,50 € par ordre, plus 7,50 € les mois avec moins de deux ordres.",
    source: { label: "bourseradar.fr", url: "https://bourseradar.fr/pea/lcl" },
    official: false,
    date: "17 octobre 2026",
  },
  {
    name: "Revolut",
    monthly: null,
    how: "Pas de PEA. Pratique au quotidien, pas pour ce plan.",
    source: { label: "bourseradar.fr", url: "https://bourseradar.fr/pea/revolut" },
    official: false,
    date: "8 décembre 2026",
  },
];

export function Platforms() {
  const sorted = PLATFORMS.toSorted((a, b) => (a.monthly ?? 1e9) - (b.monthly ?? 1e9));
  return (
    <details className="platforms">
      <summary>Comparer les plateformes</summary>
      <div>
        <p>
          Coût de douze achats de 500 €, un par mois, dans un <Term word="PEA" />. Les frais internes de l’<Term word="ETF" /> s’ajoutent partout.
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Plateforme</th>
              <th scope="col">Frais sur un an</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.name}>
                <th scope="row">
                  {p.name}
                  <small>{p.how}</small>
                  <small>
                    <a href={p.source.url} target="_blank" rel="noreferrer">
                      {p.source.label}
                    </a>
                    {p.official ? ", site officiel" : ", comparateur"} ({p.date})
                  </small>
                </th>
                <td data-label="Frais sur un an">{p.monthly === null ? "Pas de PEA" : money(new Decimal(p.monthly).times(12))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Les comparateurs touchent souvent une commission. Relis la grille tarifaire officielle avant d’ouvrir un compte.</p>
      </div>
    </details>
  );
}
