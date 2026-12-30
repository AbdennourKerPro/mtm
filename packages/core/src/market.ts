/** Titres de la simulation : cotés à Paris, en euros. Composition du CAC 40 et fonds relevés le 27 décembre 2026. */
export interface Security {
  /** Code à Paris, aussi utilisé chez le fournisseur de cours. */
  id: string;
  isin: string;
  name: string;
  kind: "action" | "fonds";
}
const list = (kind: Security["kind"], rows: [id: string, isin: string, name: string][]) => rows.map(([id, isin, name]): Security => ({ id, isin, name, kind }));

export const SECURITIES: readonly Security[] = [
  ...list("fonds", [
    ["WPEA", "IE0002XZSHO1", "iShares MSCI World Swap PEA"],
    ["DCAM", "FR001400U5Q4", "Amundi PEA Monde"],
    ["PSP5", "FR0011871128", "Amundi PEA S&P 500"],
    ["ETZ", "FR0011550193", "BNP Paribas Easy STOXX Europe 600"],
    ["PAEEM", "FR0013412020", "Amundi PEA Emergent"],
  ]),
  ...list("action", [
    ["AC", "FR0000120404", "Accor"],
    ["AI", "FR0000120073", "Air Liquide"],
    ["AIR", "NL0000235190", "Airbus"],
    ["MT", "LU1598757687", "ArcelorMittal"],
    ["CS", "FR0000120628", "AXA"],
    ["BNP", "FR0000131104", "BNP Paribas"],
    ["EN", "FR0000120503", "Bouygues"],
    ["BVI", "FR0006174348", "Bureau Veritas"],
    ["CAP", "FR0000125338", "Capgemini"],
    ["CA", "FR0000120172", "Carrefour"],
    ["ACA", "FR0000045072", "Crédit Agricole"],
    ["BN", "FR0000120644", "Danone"],
    ["DSY", "FR0014003TT8", "Dassault Systèmes"],
    ["FGR", "FR0000130452", "Eiffage"],
    ["ENGI", "FR0010208488", "Engie"],
    ["EL", "FR0000121667", "EssilorLuxottica"],
    ["ERF", "FR0014000MR3", "Eurofins Scientific"],
    ["ENX", "NL0006294274", "Euronext"],
    ["RMS", "FR0000052292", "Hermès"],
    ["KER", "FR0000121485", "Kering"],
    ["OR", "FR0000120321", "L’Oréal"],
    ["LR", "FR0010307819", "Legrand"],
    ["MC", "FR0000121014", "LVMH"],
    ["ML", "FR001400AJ45", "Michelin"],
    ["ORA", "FR0000133308", "Orange"],
    ["RI", "FR0000120693", "Pernod Ricard"],
    ["PUB", "FR0000130577", "Publicis"],
    ["RNO", "FR0000131906", "Renault"],
    ["SAF", "FR0000073272", "Safran"],
    ["SGO", "FR0000125007", "Saint-Gobain"],
    ["SAN", "FR0000120578", "Sanofi"],
    ["SU", "FR0000121972", "Schneider Electric"],
    ["GLE", "FR0000130809", "Société Générale"],
    ["STLAP", "NL00150001Q9", "Stellantis"],
    ["STMPA", "NL0000226223", "STMicroelectronics"],
    ["HO", "FR0000121329", "Thales"],
    ["TTE", "FR0000120271", "TotalEnergies"],
    ["URW", "FR0013326246", "Unibail-Rodamco-Westfield"],
    ["VIE", "FR0000124141", "Veolia"],
    ["DG", "FR0000125486", "Vinci"],
  ]),
];
const byId = new Map(SECURITIES.map((s) => [s.id, s]));
export const securityOf = (id: string) => byId.get(id);
export const securityName = (id: string) => byId.get(id)?.name ?? id;

/** Fonds monde auquel la simulation se compare. Ce n'est pas une recommandation. */
export const REFERENCE = "WPEA";
/** Le fournisseur de cours n'accepte plus la clé : sans un geste, la simulation ne bouge plus. */
export const KEY_REFUSED = "EODHD refuse la clé de MTM";
