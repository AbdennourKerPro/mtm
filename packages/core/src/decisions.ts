import { type Comparison, COST_YEARS, fundRows, PLATFORM_NAMES, rankFunds, rankPlatforms } from "./comparison.ts";
import type { MonthCard, MonthPart } from "./monthly.ts";
import { type Choices, WAYS } from "./path.ts";
import type { Plan } from "./plan.ts";

/** Versement pris en exemple quand le plan n'en prévoit pas encore. */
export const SAMPLE = 100;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const answered = (v: boolean | null) => (v === null ? "pas encore répondu" : v ? "oui" : "non");

/**
 * Ce que la personne a fixé, et ce que MTM en calcule, pour l'assistant. Le nom de la plateforme et celui du fonds y sont :
 * l'écran de l'assistant l'annonce. Ses banques connectées n'y sont pas, ni sa phrase pour les jours de baisse.
 */
export function describeDecisions(choices: Choices, plan: Plan, comparison: Comparison | null, card: MonthCard | null, format: (v: number) => string): string[] {
  const { way, platform, fund, day, newBank, auto } = choices;
  const known = fundRows(comparison).find((f) => f.isin === fund);
  const monthly = plan.monthlyEquity || SAMPLE;
  const { kept, out } = rankPlatforms(comparison, { way: way ?? "libre", monthly, newBank, auto, banks: [] });
  const rank = (r: { tied: boolean; cheapest: boolean }) => (!r.cheapest ? "" : r.tied ? ", à égalité pour les frais les plus bas" : ", frais les plus bas");
  const lines = [
    "Choix de la personne :",
    `- Qui choisit les placements : ${way ? WAYS[way].name : "pas encore décidé"}.`,
    `- Ouvrir un compte dans une autre banque lui convient : ${answered(newBank)}. Achat automatique souhaité : ${answered(auto)}.`,
    `- Plateforme : ${platform ? PLATFORM_NAMES[platform] : "pas encore choisie"}.`,
    `- Fonds : ${known ? `${known.name}, ${known.isin}` : fund ? oneLine(fund) : "pas encore choisi"}.`,
    `- Jour du versement : ${day ? `le ${day === 1 ? "1er" : day}` : "pas encore fixé"}.`,
    `Tri des plateformes par MTM avec ces réponses. Frais cumulés sur ${COST_YEARS} ans, fonds compris, pour ${plan.monthlyEquity ? "" : "un exemple de "}${format(monthly)} versés par mois :`,
    ...kept.map((k) => `- ${PLATFORM_NAMES[k.row.id]} : environ ${format(k.cost)}${rank(k)}.`),
    ...(kept.length === 0 ? ["- Aucune ne correspond à ces réponses."] : []),
    ...out.map((o) => `- ${PLATFORM_NAMES[o.row.id]}, écartée : ${o.why}`),
  ];
  // Une banque déjà connectée reste dans le tri de l'écran : le dire vaut mieux que de révéler laquelle.
  if (newBank === false) lines.push("L'écran peut garder en plus une banque où la personne est déjà cliente. MTM ne te dit pas laquelle.");
  if (platform && (way ?? "libre") === "libre")
    lines.push(
      `Tri des fonds chez ${PLATFORM_NAMES[platform]}, mêmes hypothèses :`,
      ...rankFunds(comparison, platform, monthly).map((f) => `- ${f.fund.name} : environ ${format(f.cost)}${rank(f)}${f.deal ? ", à tarif réduit chez cette plateforme" : ""}.`),
    );
  if (card) lines.push(...describeMonth(card, format));
  return lines;
}

function describeMonth(card: MonthCard, format: (v: number) => string): string[] {
  const state = (p: MonthPart) =>
    p.state === "noté" ? `achat noté de ${format(p.seen)}` : p.state === "vu" ? "virement vu sur les comptes" : p.state === "invisible" ? "MTM ne lit pas les mouvements, il ne peut pas le savoir" : p.seen > 0 ? `${format(p.seen)} vus, pas encore complet` : "pas encore fait";
  return [
    `Versement du mois, prévu le ${card.day}${card.automatic ? ", par achat automatique" : ""} :`,
    ...(card.fund ? [`- Vers le fonds, ${format(card.fund.amount)} : ${state(card.fund)}.`] : []),
    ...(card.safe ? [`- Vers ${card.safe.book}, ${format(card.safe.amount)} : ${state(card.safe)}.`] : []),
  ];
}
