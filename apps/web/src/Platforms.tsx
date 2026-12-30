import { type Comparison, fundRows, PLATFORM_NAMES, platformRows } from "@mtm/core";
import { Decimal } from "decimal.js";
import { Source } from "./Advice.tsx";
import { day, money, percent } from "./format.ts";
import { Term } from "./Lexicon.tsx";

export function Platforms({ comparison }: { comparison: Comparison | null }) {
  const rows = platformRows(comparison);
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

export function Funds({ comparison }: { comparison: Comparison | null }) {
  const funds = fundRows(comparison);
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
