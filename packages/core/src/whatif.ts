import { costOver } from "./comparison.ts";
import { SAMPLE } from "./decisions.ts";
import type { FlowView } from "./flows.ts";
import { buildPlan, type Plan, type Profile, type Reserves, type StepId } from "./plan.ts";
import { type Account, inEuros, type Portfolio } from "./portfolio.ts";
import { addMonths, HYPOTHESES, type Hypothesis, type Lump, observedPace, project, type Projection, YEARS } from "./projection.ts";
import type { Rules } from "./rules.ts";
import { about, reservesOf, STEPS } from "./situation.ts";

/** De quoi refaire le plan et la projection des écrans, avec ou sans changement. */
export interface Inputs {
  accounts: Account[];
  portfolio: Portfolio;
  profile: Profile;
  rules: Rules;
  flows: FlowView | null;
  today: string;
  /** Étapes mises de côté. */
  aside?: readonly StepId[];
}

/** Un « et si ». Rien n'est enregistré : tout ce qui n'est pas dit reste comme aujourd'hui. */
export interface Change {
  profile: Partial<Pick<Profile, "income" | "expenses" | "steady" | "costlyDebt" | "horizon" | "reaction">>;
  /** Mis de côté chaque mois. */
  monthly?: number;
  lump?: Lump;
  goal?: { amount: number; years?: number };
  fees?: { monthly?: number; options: FeeOption[] };
}
/** Une façon d'investir ou une plateforme, réduite à ses frais. */
export interface FeeOption {
  name: string;
  /** En % par an de ce qui est placé, droits de garde compris. */
  yearly: number;
  /** En euros par achat mensuel. */
  perOrder: number;
}

const HORIZONS = ["court", "moyen", "long"] as const;
const REACTIONS = ["vendre", "attendre", "racheter"] as const;
const PLACES = ["livrets", "placements"] as const;
const ORIGINS = ["compte courant", "argent nouveau"] as const;
const FEE_YEARS = [5, 10, 20] as const;
const FEE_OPTIONS = 4;
const NAME_LIMIT = 60;
const amount = (description: string) => ({ type: "number", description });

/** L'outil que Claude peut demander. MTM fait le calcul et ne lui rend que des montants arrondis. */
export const WHAT_IF_TOOL = {
  name: "simuler",
  description:
    "Refait le plan et la projection de MTM avec un changement, et les compare à aujourd'hui. À utiliser pour toute question « et si », pour savoir quand une somme sera atteinte, ou pour comparer des frais sur 5, 10 et 20 ans. Rien n'est modifié dans l'application. Ne remplis que ce qui change : le reste garde la valeur d'aujourd'hui. Les montants sont en euros.",
  input_schema: {
    type: "object" as const,
    additionalProperties: false,
    properties: {
      versement_mensuel: amount("Total mis de côté chaque mois, et non le supplément."),
      revenus: amount("Revenus nets par mois."),
      depenses: amount("Dépenses par mois."),
      revenus_reguliers: { type: "boolean", description: "Faux si les revenus varient d'un mois à l'autre." },
      credit_cher: { type: "boolean", description: "Vrai avec un crédit à la consommation ou un découvert fréquent." },
      horizon: { type: "string", enum: HORIZONS, description: "Quand l'argent placé pourrait servir : court, moins de 5 ans ; moyen, 5 à 8 ans ; long, plus de 8 ans." },
      reaction: { type: "string", enum: REACTIONS, description: "Réaction à une baisse de 30 %." },
      somme_unique: amount("Somme mise de côté en une fois, aujourd'hui."),
      somme_vers: { type: "string", enum: PLACES, description: "Où va cette somme. À remplir avec somme_unique." },
      somme_depuis: { type: "string", enum: ORIGINS, description: "D'où vient cette somme : d'un compte courant suivi par MTM, ou d'argent nouveau comme une prime. À remplir avec somme_unique." },
      objectif: amount("Patrimoine total à atteindre."),
      objectif_annees: { type: "integer", description: "Dans combien d'années atteindre l'objectif, de 1 à 10. Facultatif." },
      frais: {
        type: "object",
        additionalProperties: false,
        required: ["options"],
        description: "Compare les frais cumulés de plusieurs façons d'investir, plateformes ou fonds, avec un achat par mois. Prends les tarifs dans les comparatifs de MTM, ou ceux que la personne donne.",
        properties: {
          versement: amount("Placé chaque mois. À remplir seulement si la personne donne une autre somme que celle de son plan."),
          options: {
            type: "array",
            minItems: 1,
            maxItems: FEE_OPTIONS,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["nom", "annuels", "par_achat"],
              properties: {
                nom: { type: "string", description: `Nom court, ${NAME_LIMIT} caractères au plus.` },
                annuels: { type: "number", description: "Frais annuels en % : ceux du fonds, plus les droits de garde de la plateforme." },
                par_achat: amount("Frais d'un achat de ce montant, zéro s'il n'y en a pas."),
              },
            },
          },
        },
      },
    },
  },
};

const MOST = 10_000_000;
function parseFees(input: unknown): Change["fees"] | string {
  const { versement, options, ...rest } = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const within = (x: unknown, most: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= most;
  if (Object.keys(rest).length > 0) return `Champ inconnu dans frais : ${Object.keys(rest)[0]}.`;
  if (versement !== undefined && (!within(versement, MOST) || versement === 0)) return "versement doit être un montant positif.";
  if (!Array.isArray(options) || options.length === 0 || options.length > FEE_OPTIONS) return `options doit contenir de 1 à ${FEE_OPTIONS} lignes.`;
  const read: FeeOption[] = [];
  for (const o of options as (Record<string, unknown> | null)[]) {
    const name = typeof o?.nom === "string" ? o.nom.replace(/\s+/g, " ").trim() : "";
    if (!name || name.length > NAME_LIMIT) return `nom doit faire de 1 à ${NAME_LIMIT} caractères.`;
    if (!within(o!.annuels, 10)) return "annuels doit être un pourcentage entre 0 et 10.";
    if (!within(o!.par_achat, 1000)) return "par_achat doit être un montant entre 0 et 1 000 €.";
    read.push({ name, yearly: o!.annuels, perOrder: o!.par_achat });
  }
  return { ...(versement === undefined ? {} : { monthly: versement }), options: read };
}
/** Contrôle la demande de Claude. Renvoie un texte s'il faut la corriger. */
export function parseChange(input: unknown): Change | string {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Demande illisible.";
  const v = input as Record<string, unknown>;
  const names = Object.keys(v);
  const unknown = names.find((k) => !Object.hasOwn(WHAT_IF_TOOL.input_schema.properties, k));
  if (unknown) return `Champ inconnu : ${unknown}.`;
  if (names.length === 0) return "Aucun changement à simuler.";
  for (const k of ["versement_mensuel", "revenus", "depenses", "somme_unique", "objectif"]) {
    const n = v[k];
    if (n !== undefined && (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > MOST)) return `${k} doit être un montant positif.`;
  }
  for (const k of ["revenus_reguliers", "credit_cher"]) if (v[k] !== undefined && typeof v[k] !== "boolean") return `${k} doit être vrai ou faux.`;
  for (const [k, list] of [["horizon", HORIZONS], ["reaction", REACTIONS], ["somme_vers", PLACES], ["somme_depuis", ORIGINS]] as const)
    if (v[k] !== undefined && !(list as readonly unknown[]).includes(v[k])) return `${k} doit être : ${list.join(", ")}.`;
  if ([v.somme_unique, v.somme_vers, v.somme_depuis].some((x) => x !== undefined) && [v.somme_unique, v.somme_vers, v.somme_depuis].includes(undefined))
    return "somme_unique, somme_vers et somme_depuis vont ensemble.";
  const years = v.objectif_annees;
  if (years !== undefined && (!Number.isInteger(years) || (years as number) < 1 || (years as number) > YEARS[2] || v.objectif === undefined))
    return `objectif_annees doit être un nombre entier de 1 à ${YEARS[2]}, avec un objectif.`;

  const fees = v.frais === undefined ? undefined : parseFees(v.frais);
  if (typeof fees === "string") return fees;

  const profile: Change["profile"] = {};
  if (v.revenus !== undefined) profile.income = v.revenus as number;
  if (v.depenses !== undefined) profile.expenses = v.depenses as number;
  if (v.revenus_reguliers !== undefined) profile.steady = v.revenus_reguliers as boolean;
  if (v.credit_cher !== undefined) profile.costlyDebt = v.credit_cher as boolean;
  if (v.horizon !== undefined) profile.horizon = v.horizon as Profile["horizon"];
  if (v.reaction !== undefined) profile.reaction = v.reaction as Profile["reaction"];
  return {
    profile,
    ...(v.versement_mensuel !== undefined ? { monthly: v.versement_mensuel as number } : {}),
    ...(v.somme_unique !== undefined ? { lump: { amount: v.somme_unique as number, to: v.somme_vers as Lump["to"], fromCurrent: v.somme_depuis === "compte courant" } } : {}),
    ...(v.objectif !== undefined ? { goal: { amount: v.objectif as number, ...(years !== undefined ? { years: years as number } : {}) } } : {}),
    ...(fees ? { fees } : {}),
  };
}

interface View {
  plan: Plan;
  monthly: number;
  projection: Projection | null;
  /** La même projection avec un autre versement. */
  at: (monthly: number) => Projection | null;
}

/** Comme les écrans : le rythme constaté s'il est positif, sinon celui du plan. */
function today({ accounts, portfolio, profile, rules, flows, aside }: Inputs): View {
  const plan = buildPlan(profile, reservesOf(accounts, portfolio), rules, aside);
  const pace = observedPace(flows) ?? 0;
  const at = (monthly: number) => project({ accounts, portfolio, plan, rules }, monthly);
  const monthly = pace > 0 ? pace : plan.capacity;
  return { plan, monthly, projection: at(monthly), at };
}

function changed(i: Inputs, change: Change, now: View): View {
  const { accounts, portfolio, rules } = i;
  const { lump } = change;
  const r = reservesOf(accounts, portfolio);
  const reserves: Reserves = !lump
    ? r
    : lump.to === "livrets"
      ? { ...r, savings: r.savings + lump.amount }
      : { ...r, invested: r.invested + lump.amount, placed: (r.placed ?? r.invested) + lump.amount };
  const plan = buildPlan({ ...i.profile, ...change.profile }, reserves, rules, i.aside);
  const at = (monthly: number) => project({ accounts, portfolio, plan, rules }, monthly, lump);
  // Un revenu ou une dépense qui change déplace d'autant ce qui est mis de côté.
  const monthly = change.monthly ?? Math.max(0, now.monthly + plan.capacity - now.plan.capacity);
  return { plan, monthly, projection: at(monthly), at };
}

const month = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
/** À la centaine, comme à l'écran. */
const rough = (v: number) => `${(Math.round(v / 100) * 100 || 0).toLocaleString("fr-FR")} €`;
const when = (months: number | null | undefined, day: string) => (months == null ? "pas dans les dix ans" : months === 0 ? "déjà fait" : month.format(new Date(addMonths(day, months))));
const total = (p: Projection | null, year: number) => {
  if (!p) return "non calculé";
  const { low, mid, high } = p.points[12 * year]!;
  return high - low < 100 ? `environ ${rough(low)}` : `${rough(low)}, ${rough(mid)} ou ${rough(high)}`;
};
const step = (plan: Plan) => {
  const s = plan.steps.find((x) => x.state === "maintenant");
  return s ? STEPS[s.id] : plan.steps.some((x) => x.state === "de côté") ? "aucune, le reste est mis de côté" : "aucune, le plan est suivi";
};
const RATES = `${HYPOTHESES.low} %, ${HYPOTHESES.mid} % ou ${HYPOTHESES.high} %`;
const NOTES = `Quand trois totaux sont donnés, les actions rapportent ${RATES} par an : ce sont des hypothèses, pas des probabilités, et le résultat peut être plus bas. Livrets à leur taux d'aujourd'hui, comptes courants laissés tels quels. Ni impôts, ni frais, ni hausse des prix.`;
const STUCK = "Sans argent mis de côté chaque mois, ou avec un crédit cher à rembourser d'abord, MTM ne fait pas de projection.";

/** La projection des écrans, en quelques lignes. */
export function describeOutlook(i: Inputs): string[] {
  const { monthly, projection: p } = today(i);
  if (!p) return [`Projection : ${STUCK}`];
  return [
    `Projection de MTM, en mettant ${about(monthly)} de côté chaque mois (${(observedPace(i.flows) ?? 0) > 0 ? "rythme observé sur les comptes" : "ce que prévoit le plan"}) :`,
    `- Réserve complète : ${when(p.cushion, i.today)}`,
    ...(p.invest === null ? [] : [`- Premier versement à long terme : ${when(p.invest, i.today)}`]),
    ...YEARS.map((y) => `- Total dans ${y} an${y > 1 ? "s" : ""} : ${total(p, y)}`),
    NOTES,
  ];
}

const reached = (p: Projection | null, h: Hypothesis, goal: number) => p?.points.find((x) => x[h] >= goal)?.month ?? null;
/** Le plus petit versement mensuel, à dix euros près, qui atteint l'objectif à temps. */
function needed(v: View, h: Hypothesis, goal: number, years: number): number | null {
  const enough = (monthly: number) => (v.at(monthly)?.points[12 * years]![h] ?? -Infinity) >= goal;
  // Par pas de dix euros, de 10 € à environ 1,3 million.
  let [low, high] = [0, 2 ** 17];
  if (!enough(10 * high)) return null;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (enough(10 * middle)) high = middle;
    else low = middle;
  }
  return 10 * high;
}

/** Les frais payés, au même calcul que les écrans qui comparent plateformes et fonds. */
function describeFees({ monthly: given, options }: NonNullable<Change["fees"]>, plan: Plan, total: number | undefined): string[] {
  const planned = Math.round(total === undefined ? plan.monthlyEquity : total * plan.equityShare);
  const monthly = given ?? (planned || SAMPLE);
  const n = (v: number) => v.toLocaleString("fr-FR");
  return [
    `Frais cumulés avec ${about(monthly)} placés chaque mois${given === undefined && !planned ? ", pris en exemple" : ""} :`,
    ...options.map((o) => `- ${o.name}, ${n(o.yearly)} % par an et ${n(o.perOrder)} € par achat : ${FEE_YEARS.map((y) => `${about(costOver({ monthly, yearly: o.yearly, perOrder: o.perOrder }, y))} sur ${y} ans`).join(", ")}`),
    `Calcul de frais seulement, si les placements rapportent ${HYPOTHESES.mid} % par an : une hypothèse, pas une prévision. Les tarifs peuvent changer.`,
  ];
}

/** Le texte rendu à Claude, montré tel quel sous sa réponse. Aucun montant exact n'y figure. */
export function whatIf(i: Inputs, change: Change): string {
  const now = today(i);
  const then = changed(i, change, now);
  const { lump, goal, fees } = change;
  const compared = Object.keys(change.profile).length > 0 || change.monthly !== undefined || lump !== undefined;
  const costs = fees ? describeFees(fees, then.plan, change.monthly) : [];
  if (fees && !compared && !goal) return costs.join("\n");
  const row = (name: string, read: (v: View) => string) => {
    const [before, after] = [read(now), read(then)];
    return `- ${name} : ${!compared ? before : before === after ? `${before}, sans changement` : `${after}, contre ${before} aujourd'hui`}`;
  };
  const invests = now.plan.equityShare > 0 || then.plan.equityShare > 0;
  const lines = [
    compared ? "Avec ce changement :" : "Aujourd'hui :",
    row("Mis de côté chaque mois", (v) => about(v.monthly)),
    row("Étape en cours", (v) => step(v.plan)),
    row("Réserve visée", (v) => about(v.plan.cushionTarget)),
    row("Réserve complète", (v) => (v.plan.cushionMissing === 0 ? "déjà fait" : v.projection ? when(v.projection.cushion, i.today) : "non calculé")),
    ...(invests
      ? [
          row("Part de l'épargne en actions, une fois la réserve complète", (v) => `${Math.round(v.plan.equityShare * 100)} %`),
          row("Premier versement à long terme", (v) => (v.projection ? when(v.projection.invest, i.today) : "non calculé")),
        ]
      : []),
    ...YEARS.map((y) => row(`Total dans ${y} an${y > 1 ? "s" : ""}`, (v) => total(v.projection, y))),
  ];
  if (lump?.fromCurrent) {
    const current = i.accounts.filter((a) => a.envelope === "Compte courant" && inEuros(a)).reduce((sum, a) => sum + (i.portfolio.accounts.get(a.id)?.cash.toNumber() ?? 0), 0);
    if (lump.amount > current) lines.push("Attention : les comptes courants suivis n'ont pas cette somme.");
    else if (current - lump.amount < (change.profile.expenses ?? i.profile.expenses)) lines.push("Attention : il resterait moins d'un mois de dépenses sur les comptes courants.");
  }
  if (goal) {
    lines.push(`Objectif de ${rough(goal.amount)} au total :`);
    const names: [Hypothesis, string][] = invests ? [["low", "actions à 0 % par an"], ["mid", `actions à ${HYPOTHESES.mid} % par an`]] : [["low", "livrets seulement"]];
    for (const [h, name] of names) {
      lines.push(`- Atteint, ${name} : ${then.projection ? when(reached(then.projection, h, goal.amount), i.today) : "non calculé"}`);
      if (!goal.years) continue;
      const monthly = needed(then, h, goal.amount, goal.years);
      lines.push(`- À mettre de côté chaque mois pour l'atteindre dans ${goal.years} an${goal.years > 1 ? "s" : ""}, ${name} : ${monthly === null ? "non calculé" : `environ ${about(monthly)}`}`);
    }
  }
  if (!then.projection || !now.projection) lines.push(STUCK);
  if (then.projection?.capped) lines.push("Une partie dépasse le plafond des livrets : elle est comptée sans intérêts.");
  return [...lines, NOTES, ...costs].join("\n");
}
