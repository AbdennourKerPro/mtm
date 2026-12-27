import { type Comparison, PLATFORM_NAMES, type PlatformId, type WorldFund, yearlyFees } from "@mtm/core";
import { Decimal } from "decimal.js";
import { Source } from "./Advice.tsx";
import { day, money, percent } from "./format.ts";
import { Term } from "./Lexicon.tsx";

interface Row {
  id: PlatformId;
  /** Coût d'un achat de 500 € par mois, en euros par mois. Null si le PEA n'existe pas. */
  monthly: number | null;
  how: string;
  source: string;
  readOn: string;
}

/** Relevé à la main sur des comparateurs, fin 2026. Sert tant que Claude n'a pas relu la page officielle d'une plateforme. */
const BY_HAND: Row[] = [
  { id: "trade-republic", monthly: 0, how: "Achats programmés sans frais, dès 10 €. Un achat ponctuel coûte 1 €.", source: "https://www.vosfinancesperso.fr/pea/courtiers/trade-republic.html", readOn: "2026-12-04" },
  { id: "fortuneo", monthly: 0, how: "Premier ordre du mois offert jusqu’à 500 € avec l’offre Starter, puis 0,35 %.", source: "https://www.fortuneo.fr/bourse/ordre-offert-starter", readOn: "2026-12-25" },
  { id: "boursobank", monthly: 1.99, how: "Gratuit à l’achat sur une sélection d’ETF Amundi, dès 100 € par ordre. Il faut y ouvrir un compte bancaire.", source: "https://www.vosfinancesperso.fr/pea/courtiers/boursobank.html", readOn: "2026-12-04" },
  { id: "bourse-direct", monthly: 0.99, how: "Tarif par ordre jusqu’à 500 €.", source: "https://www.meilleur-pea.fr/", readOn: "2026-12-26" },
  { id: "lcl", monthly: 10, how: "Bourse Expert : 2,50 € par ordre, plus 7,50 € les mois avec moins de deux ordres.", source: "https://bourseradar.fr/pea/lcl", readOn: "2026-10-17" },
  { id: "revolut", monthly: null, how: "Pas de PEA. Pratique au quotidien, pas pour ce plan.", source: "https://bourseradar.fr/pea/revolut", readOn: "2026-12-08" },
];

export function Platforms({ comparison }: { comparison: Comparison | null }) {
  const rows = BY_HAND.map((r): Row => {
    const read = comparison?.platforms.find((p) => p.id === r.id);
    return read ? { id: r.id, monthly: read.pea ? yearlyFees(read) / 12 : null, how: read.how, source: read.source, readOn: read.readOn } : r;
  }).sort((a, b) => (a.monthly ?? 1e9) - (b.monthly ?? 1e9));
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
            {rows.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  {PLATFORM_NAMES[p.id]}
                  <small>{p.how}</small>
                  <Source url={p.source} readOn={p.readOn} />
                </th>
                <td data-label="Frais sur un an">{p.monthly === null ? "Pas de PEA" : money(new Decimal(p.monthly).times(12))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">
          MTM ne te dit pas laquelle choisir. Regarde aussi les ETF proposés, l’achat programmé et le service client, et relis la grille tarifaire officielle avant
          d’ouvrir un compte. Les sites comparateurs touchent souvent une commission.
        </p>
      </div>
    </details>
  );
}

/** Relevé sur les pages des émetteurs le 27 décembre 2026, avant le premier relevé de Claude. */
const FUNDS: WorldFund[] = [
  { name: "iShares MSCI World Swap PEA UCITS ETF", isin: "IE0002XZSHO1", index: "MSCI World", fee: 0.2, size: null, source: "https://www.blackrock.com/fr/particuliers/products/335178/ishares-msci-world-swap-pea-ucits-etf", readOn: "2026-12-27" },
  { name: "Amundi PEA Monde (MSCI World) UCITS ETF", isin: "FR001400U5Q4", index: "MSCI World", fee: 0.2, size: 1985, source: "https://www.amundietf.fr/pdfDocuments/monthly-factsheet/FR001400U5Q4/FRA/FRA/INSTITUTIONNEL/ETF", readOn: "2026-12-27" },
];

export function Funds({ comparison }: { comparison: Comparison | null }) {
  const funds = (comparison?.funds.length ? comparison.funds : FUNDS).toSorted((a, b) => a.fee - b.fee || a.name.localeCompare(b.name, "fr"));
  return (
    <details className="platforms">
      <summary>Comparer les fonds monde</summary>
      <div>
        <p>Pour les départager, regarde dans cet ordre :</p>
        <ul className="rules">
          <li>Il est accepté dans un PEA, et ta plateforme le propose sans frais d’achat élevés.</li>
          <li>Son indice couvre bien le monde entier. Le MSCI World suit les pays développés, pas les pays émergents.</li>
          <li>Ses frais annuels : ils sont prélevés chaque année, même quand le fonds baisse.</li>
          <li>Sa taille : au-delà de 100 millions d’euros, il risque moins d’être fermé.</li>
          <li>Il réinvestit les dividendes, mention « Acc » ou « C », si tu n’as pas besoin de revenus.</li>
        </ul>
        <table>
          <thead>
            <tr>
              <th scope="col">Fonds</th>
              <th scope="col">Frais par an</th>
            </tr>
          </thead>
          <tbody>
            {funds.map((f) => (
              <tr key={f.isin}>
                <th scope="row">
                  {f.name}
                  <small>
                    {f.isin}, indice {f.index}
                    {f.size !== null && `, ${f.size.toLocaleString("fr-FR")} millions d’euros`}
                  </small>
                  <Source url={f.source} readOn={f.readOn} />
                </th>
                <td data-label="Frais par an">{percent(f.fee)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Triés par frais, puis par nom. MTM ne te dit pas lequel choisir. Dernier relevé : {day(funds.map((f) => f.readOn).sort().at(-1)!)}.</p>
      </div>
    </details>
  );
}
