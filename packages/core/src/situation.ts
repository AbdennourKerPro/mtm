import { Decimal } from "decimal.js";
import type { Closes } from "./active.ts";
import type { LedgerEvent } from "./events.ts";
import { idleCash, wealthChange, wealthHistory } from "./indicators.ts";
import { buildPlan, type Plan, type Profile, type Reserves, type StepId } from "./plan.ts";
import type { Rules } from "./rules.ts";
import { type Account, computePortfolio, inEuros, isSavings, type Portfolio, SAVINGS, sumTotals } from "./portfolio.ts";
import { renderSignal, type StoredSignal } from "./watch.ts";

const totalsOf = (accounts: Account[], portfolio: Portfolio, keep: (a: Account) => boolean) =>
  sumTotals(accounts.filter(keep).flatMap((a) => portfolio.accounts.get(a.id) ?? []));

/** Ce que les comptes suivis disent de l'avancement du plan. */
export const reservesOf = (accounts: Account[], portfolio: Portfolio): Reserves => ({
  savings: totalsOf(accounts, portfolio, (a) => isSavings(a.envelope) && inEuros(a)).cash.toNumber(),
  books: Object.fromEntries(
    SAVINGS.flatMap((envelope) => {
      const keep = (a: Account) => a.envelope === envelope && inEuros(a);
      return accounts.some(keep) ? [[envelope, totalsOf(accounts, portfolio, keep).cash.toNumber()]] : [];
    }),
  ),
  hasLep: accounts.some((a) => a.envelope === "LEP"),
  hasPea: accounts.some((a) => a.envelope === "PEA"),
  invested: totalsOf(accounts, portfolio, (a) => a.pocket === "long").cost.toNumber(),
  placed: totalsOf(accounts, portfolio, (a) => a.pocket === "long").value.toNumber(),
});

const HORIZON = { court: "moins de 5 ans", moyen: "5 à 8 ans", long: "plus de 8 ans" } as const;
export const STEPS: Record<StepId, string> = {
  dettes: "rembourser les crédits chers",
  lep: "ouvrir un LEP, ou vérifier si on y a droit",
  reserve: "compléter la réserve de sécurité",
  pea: "ouvrir un PEA",
  investir: "investir chaque mois à long terme",
};
const STATES = { fait: "fait", maintenant: "à faire maintenant", ensuite: "ensuite", "de côté": "mise de côté par la personne pour l'instant" } as const;

/** À la dizaine d'euros : assez pour expliquer, sans livrer les montants exacts. */
export const about = (v: Decimal.Value) => `${(new Decimal(v).div(10).round().times(10).toNumber() || 0).toLocaleString("fr-FR")} €`;
const daysBefore = (date: string, days: number) => new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);

/**
 * Les finances, telles que Claude les reçoit pour les conseils et l'assistant : ce texte part chez un service extérieur.
 * Il ne contient jamais le nom des comptes, des banques ou des titres, les notes, le détail du journal,
 * les identifiants ou le revenu fiscal. Toute donnée ajoutée ici doit d'abord être annoncée à l'écran.
 */
export function describeSituation(accounts: Account[], events: LedgerEvent[], profile: Profile | null, today: string, rules?: Rules, quotes: Closes = {}, aside: readonly StepId[] = []): string {
  const portfolio = computePortfolio(events, quotes);
  const lines = [`Date : ${today}.`];

  const byEnvelope = new Map<string, Decimal>();
  for (const a of accounts) {
    const t = portfolio.accounts.get(a.id);
    const group = inEuros(a) ? a.envelope : "Comptes en devises, convertis en euros";
    if (t) byEnvelope.set(group, (byEnvelope.get(group) ?? new Decimal(0)).plus(t.cash).plus(t.value));
  }
  if (byEnvelope.size === 0) lines.push("Aucun compte suivi pour l'instant.");
  else {
    lines.push("Argent par type de compte :", ...[...byEnvelope].map(([name, v]) => `- ${name} : ${about(v)}`));
    const history = wealthHistory(events, accounts.map((a) => a.id), quotes);
    const change = wealthChange(history, daysBefore(today, 30))!;
    lines.push(`Patrimoine suivi : ${about(history.at(-1)!.total)}.`);
    if (history.length > 1) lines.push(`Évolution depuis le ${change.since} : ${about(change.amount)}.`);
  }

  const invested = totalsOf(accounts, portfolio, (a) => a.pocket !== "reserve");
  const priced = portfolio.positions.some((p) => p.price && accounts.some((a) => a.id === p.accountId && a.pocket !== "reserve"));
  if (!invested.cost.isZero() || !invested.realized.isZero() || !invested.dividends.isZero())
    lines.push(
      `Placements : ${about(invested.cost)} investis au prix d'achat, ${about(invested.realized.plus(invested.dividends))} de gains réalisés et dividendes, ${about(invested.fees)} de frais. ${priced ? `Valeur au dernier cours de clôture : ${about(invested.value)}.` : "La valeur du jour n'est pas connue."}`,
    );

  if (!profile) lines.push("Situation non renseignée : revenus, dépenses et plan inconnus.");
  else {
    const reserves = reservesOf(accounts, portfolio);
    lines.push(
      `Revenus : ${about(profile.income)} par mois. Dépenses : ${about(profile.expenses)} par mois.`,
      `Horizon des placements : ${HORIZON[profile.horizon]}.`,
      ...describePlan(buildPlan(profile, reserves, rules, aside), reserves),
    );
    if (profile.expenses > 0 && byEnvelope.size > 0) {
      const cash = (keep: (a: Account) => boolean) => totalsOf(accounts, portfolio, keep).cash;
      const current = cash((a) => a.envelope === "Compte courant" && inEuros(a));
      const { idle, yearlyInterest } = idleCash(current, cash((a) => a.envelope === "Livret A"), profile.expenses, rules);
      const months = Decimal.max(0, current.plus(reserves.savings)).div(profile.expenses).toDecimalPlaces(1, Decimal.ROUND_DOWN);
      lines.push(
        `Dépenses couvertes par les comptes courants et les livrets : ${months.toNumber().toLocaleString("fr-FR")} mois.`,
        `Argent qui dort sur les comptes courants, au-delà d'un mois de dépenses : ${about(idle)}. Sur un Livret A, il rapporterait environ ${about(yearlyInterest)} par an.`,
      );
    }
  }
  return lines.join("\n");
}

function describePlan(plan: Plan, reserves: Reserves): string[] {
  return [
    `Reste chaque mois : ${plan.overspending ? "rien, les dépenses dépassent les revenus" : about(plan.capacity)}.`,
    `Réserve de sécurité visée : ${about(plan.cushionTarget)}, soit ${plan.cushionMonths} mois de dépenses. Déjà sur les livrets : ${about(reserves.savings)}. Manque : ${about(plan.cushionMissing)}.`,
    ...(plan.monthsToCushion ? [`Temps pour la compléter en y mettant tout le reste : ${plan.monthsToCushion} mois.`] : []),
    `Répartition mensuelle prévue une fois la réserve complète : ${about(plan.monthlyEquity)} en actions, ${about(plan.monthlySafe)} sur livrets.`,
    ...(plan.shortTermCap > 0 ? [`Plafond de la poche court terme en argent réel : ${about(plan.shortTermCap)}.`] : []),
    "Étapes du plan à long terme, dans l'ordre :",
    ...plan.steps.map((s) => `- ${STEPS[s.id]} : ${STATES[s.state]}`),
  ];
}

/** Assez pour répondre à « que s'est-il passé ? », sans tout renvoyer à chaque question. */
const RECENT = 12;
/**
 * Le carnet de route tel que l'assistant le reçoit : la version sans montant, celle de l'écran verrouillé.
 * Un compte y porte son type et une banque aucun nom.
 */
export function describeSignals(signals: StoredSignal[], accounts: Account[]): string[] {
  if (signals.length === 0) return [];
  const kindOf = (s: StoredSignal) => {
    const a = accounts.find((x) => x.id === (s.data.id ?? s.key.split(":")[1]));
    return a ? `ton compte « ${a.envelope} »` : "un de tes comptes";
  };
  return [
    "Carnet de route, du plus récent au plus ancien :",
    ...signals.slice(0, RECENT).map((s) => {
      const data = { ...s.data, ...(s.data.bank === undefined ? {} : { bank: "une de tes banques" }), ...(s.data.account === undefined ? {} : { account: kindOf(s) }), ...(s.kind === "offre" ? { name: "Une offre garantie" } : {}) };
      const { title, text } = renderSignal({ kind: s.kind, data }, { amounts: false });
      return `- ${s.day}${s.urgency !== "info" && !s.readAt ? ", geste à faire" : ""} : ${title}. ${text}`;
    }),
  ];
}

/** Règles publiques utilisées par les calculs, pour que l'assistant cite les mêmes chiffres que les écrans. */
export const describeRules = (rules: Rules) =>
  `Livret A : ${rules.livretA.rate.toLocaleString("fr-FR")} % par an, plafond ${rules.livretA.ceiling.toLocaleString("fr-FR")} €. LDDS : même taux, plafond ${rules.ldds.ceiling.toLocaleString("fr-FR")} €. LEP : ${rules.lep.rate.toLocaleString("fr-FR")} % par an, plafond ${rules.lep.ceiling.toLocaleString("fr-FR")} €, sous condition de revenu. Relevé le ${rules.checkedOn}. La poche court terme est limitée à ${rules.shortTermShare * 100} % de ce qui est placé à long terme.`;
