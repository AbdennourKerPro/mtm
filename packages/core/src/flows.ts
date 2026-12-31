import { isAside, type Plan, type StepId } from "./plan.ts";
import { type Account, inEuros, isSavings } from "./portfolio.ts";
import { daysBetween } from "./rules.ts";
import { about } from "./situation.ts";

/** Un mouvement comptabilisé par la banque, en euros. Son libellé ne quitte jamais MTM. */
export interface Move {
  account: string;
  id: string;
  /** AAAA-MM-JJ. */
  day: string;
  /** Négatif pour une sortie. */
  amount: number;
  label: string;
  party: string | null;
}
/** `interne` : entre deux comptes courants de la personne. `épargne` : vers un livret ou un placement, ou depuis eux. */
export type Nature = "entrée" | "sortie" | "interne" | "épargne";
export interface SortedMove extends Move {
  nature: Nature;
  /** Nom court, sans numéro ni référence. */
  name: string;
  /** Contrepartie normalisée : les mouvements qui la partagent vont ensemble. */
  key: string;
  /** Compte d'épargne concerné, quand MTM le reconnaît. */
  target?: string;
  /** La personne a déjà dit ce que c'est. */
  ruled?: true;
}

/** Corrections de la personne, par contrepartie : un compte d'épargne, « autre » ou « non ». Réglage synchronisé, sous la clé « mouvements ». */
export type MoveRules = Record<string, string>;
export const NOT_SAVINGS = "non";
/** De l'épargne, sur un compte que MTM ne suit pas. */
export const OTHER_SAVINGS = "autre";
export function moveRules(body: unknown): MoveRules {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return Object.fromEntries(Object.entries(body).filter((e): e is [string, string] => typeof e[1] === "string"));
}

export interface MonthFlow {
  /** AAAA-MM. */
  month: string;
  in: number;
  out: number;
  /** Vers l'épargne et les placements, retraits déduits. */
  saved: number;
  /** Dont ce qui va vers les placements à long terme. Absent d'une copie gardée avant cette version. */
  invested?: number;
}
export interface Regular {
  key: string;
  name: string;
  account: string;
  /** Dernier montant, positif. */
  amount: number;
  first: string;
  last: string;
  /** Prochaine date probable. */
  next: string;
  count: number;
}
export interface FlowView {
  /** Jour de la dernière lecture. */
  readOn: string;
  /** Du plus ancien au mois en cours. */
  months: MonthFlow[];
  /** Mois entièrement connus. */
  complete: string[];
  /** Sorties régulières encore actives, de la plus chère à la moins chère. */
  regulars: Regular[];
  pay: Regular | null;
  /** Médiane des derniers mois complets, trois au plus. Null en dessous de deux. */
  observed: { income: number; expenses: number; months: number } | null;
  /** Frais bancaires, par mois. */
  fees: Record<string, number>;
  /** 45 derniers jours, du plus récent au plus ancien. */
  moves: SortedMove[];
  /** Premier jour connu. */
  since: string;
}

export const FLOWS = {
  /** Jours entre les deux côtés d'un virement. */
  pairDays: 3,
  /** Écart de montant toléré entre deux échéances. */
  tolerance: 0.1,
  /** Un salaire peut être reconnu dès la deuxième fois, au-delà de ce montant. */
  payFloor: 500,
  recentDays: 45,
} as const;

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const cents = (v: number) => Math.round(v * 100);
/** Le « + 0 » évite d'afficher « -0 ». */
const euros = (c: number) => c / 100 + 0;
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
/** Même jour du mois suivant, ou son dernier jour. */
export function nextMonth(day: string) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}
const previousMonth = (month: string) => shift(`${month}-01`, -1).slice(0, 7);
const median = (values: number[]) => {
  const v = values.toSorted((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
};

/** Ni la façon de payer ni le mois ne disent avec qui : « Salaire novembre » et « Salaire décembre » vont ensemble. */
const NOISE = new Set("PRLV PRELEVEMENT PRELEVEMENTS SEPA VIR VIREMENT VIREMENTS CB CARTE PAIEMENT PAYMENT ACHAT FACTURE INST INSTANTANE PERMANENT RECU EMIS EUROPEEN FAVEUR REF MANDAT NUM NO JANVIER FEVRIER MARS AVRIL MAI JUIN JUILLET AOUT SEPTEMBRE OCTOBRE NOVEMBRE DECEMBRE".split(" "));
const SMALL = new Set("EN DE DU DES LA LE LES L D ET POUR PAR A AU VERS".split(" "));
const words = (text: string) => text.split(/[^\p{L}\p{N}&'’]+/u).filter((w) => w && !/\d/.test(w));
const useful = (text: string) => words(text).filter((w) => !NOISE.has(plain(w)));
const keyOf = (m: Move) => useful(m.party?.trim() || m.label).filter((w) => !SMALL.has(plain(w))).slice(0, 3).map(plain).join(" ");
function nameOf(m: Move) {
  // Le nom d'une contrepartie se garde entier. Un libellé commence par la façon de payer.
  const parts = (m.party?.trim() ? words(m.party) : useful(m.label)).slice(0, 5);
  while (SMALL.has(plain(parts[0] ?? ""))) parts.shift();
  // « Livret A » garde son « A ». Une coupure ne laisse pas un « et » tout seul.
  while (parts.length > 2 && SMALL.has(plain(parts.at(-1)!))) parts.pop();
  const name = parts.join(" ");
  if (!name) return m.label.trim().slice(0, 40) || (m.amount > 0 ? "Versement" : "Paiement");
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s'’&])\p{L}/gu, (l) => l.toUpperCase()).replace(/ (Du|De|Des|La|Le|Les|Et)(?= )/g, (l) => l.toLowerCase()) : name;
}

const FEES = /COMMISSIONS? D.?INTERVENTION|\bAGIOS\b|INTERETS DEBITEURS|TENUE DE COMPTE|COTISATION (CARTE|CB|COMPTE|MENSUELLE)|\bFRAIS (BANCAIRE|DE TENUE|TENUE|VIREMENT|REJET|PAIEMENT|RETRAIT|CARTE|HORS|ETRANGER|PRELEVEMENT|IRREGULARITE)/;
const CASH_OR_CARD = /^(CB|CARTE|RETRAIT|DAB|ACHAT)\b/;
/** Le livret ou le placement qu'un libellé nomme. */
const NAMED: [RegExp, Account["envelope"][]][] = [
  [/\bLIV(RET)?\.? ?A\b/, ["Livret A"]],
  [/\bLEP\b|EPARGNE POPULAIRE/, ["LEP"]],
  [/\bLDDS?\b|DEVELOPPEMENT DURABLE/, ["LDDS"]],
  [/\bPEA\b/, ["PEA", "PEA-PME"]],
  [/\bLIVRET\b|\bEPARGNE\b|\bCSL\b/, ["Livret A", "LEP", "LDDS", "Autre livret"]],
];
/** Ni des frais, ni un paiement par carte : l'argent peut être allé vers un autre compte de la personne. */
export const couldBeTransfer = (m: Move) => !FEES.test(plain(m.label)) && !CASH_OR_CARD.test(plain(m.label));
const isCurrent = (a: Account | undefined) => a?.envelope === "Compte courant";

/** Donne une nature à chaque mouvement. Les corrections de la personne passent avant les mots du libellé. */
export function sortMoves(moves: Move[], accounts: Account[], rules: MoveRules = {}): SortedMove[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const known = moves.filter((m) => byId.has(m.account)).toSorted((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  const credits = new Map<number, Move[]>();
  for (const m of known) if (m.amount > 0) credits.set(cents(m.amount), [...(credits.get(cents(m.amount)) ?? []), m]);
  const pairs = new Map<Move, Move>();
  for (const out of known) {
    if (out.amount >= 0) continue;
    const candidates = (credits.get(-cents(out.amount)) ?? []).filter((c) => !pairs.has(c) && c.account !== out.account && Math.abs(daysBetween(out.day, c.day)) <= FLOWS.pairDays);
    const other = candidates.toSorted((a, b) => Math.abs(daysBetween(out.day, a.day)) - Math.abs(daysBetween(out.day, b.day)))[0];
    if (other) pairs.set(out, other).set(other, out);
  }
  // Les mêmes libellés reviennent sans cesse : chacun n'est lu qu'une fois.
  const read = new Map<string, { name: string; key: string; text: string }>();
  const readOnce = (m: Move) => {
    const id = `${m.amount > 0}|${m.party ?? ""}|${m.label.replace(/\d+/g, "0")}`;
    let r = read.get(id);
    // « Caisse d'épargne » est une banque, pas un livret.
    if (!r) read.set(id, (r = { name: nameOf(m), key: keyOf(m), text: plain(`${m.label} ${m.party ?? ""}`).replace(/CAISSES? D.?EPARGNE/g, "") }));
    return r;
  };
  return known.map((m) => {
    const { name, key, text } = readOnce(m);
    const base = { ...m, name, key };
    // Vu du livret lui-même, un versement a déjà été compté côté compte courant.
    if (!isCurrent(byId.get(m.account))) return { ...base, nature: "interne" };
    const pair = pairs.get(m);
    if (pair) return isCurrent(byId.get(pair.account)) ? { ...base, nature: "interne" } : { ...base, nature: "épargne", target: pair.account };
    const flow = { ...base, nature: m.amount > 0 ? "entrée" : "sortie" } as const;
    const rule = Object.hasOwn(rules, base.key) ? rules[base.key] : undefined;
    if (rule === NOT_SAVINGS) return { ...flow, ruled: true };
    if (rule === OTHER_SAVINGS) return { ...base, nature: "épargne" };
    if (rule !== undefined && byId.has(rule)) return { ...base, nature: "épargne", target: rule };
    if (FEES.test(text) || CASH_OR_CARD.test(text)) return flow;
    const named = NAMED.find(([pattern]) => pattern.test(text));
    if (!named) return flow;
    const targets = accounts.filter((a) => !a.hidden && named[1].includes(a.envelope));
    return { ...base, nature: "épargne", ...(targets.length === 1 ? { target: targets[0]!.id } : {}) };
  });
}

/** Échéances espacées d'un mois, à 10 % près. Un mois manqué ne casse pas la série : un treizième mois, par exemple. */
function series(moves: SortedMove[], least: number): Regular[] {
  const groups = new Map<string, SortedMove[]>();
  for (const m of moves) if (m.key) groups.set(`${m.account}|${m.key}`, [...(groups.get(`${m.account}|${m.key}`) ?? []), m]);
  return [...groups.values()].flatMap((group) => {
    // Une boulangerie donne aussi des montants proches à un mois d'écart : trop d'achats, pas une échéance.
    const months = daysBetween(group[0]!.day, group.at(-1)!.day) / 28 + 1;
    if (group.length < least || group.length > 3 * months) return [];
    const chains: SortedMove[][] = [];
    for (const m of group) {
      const chain = chains.find((c) => {
        const last = c.at(-1)!;
        const gap = daysBetween(last.day, m.day);
        return ((gap >= 27 && gap <= 33) || (gap >= 57 && gap <= 64)) && Math.abs(m.amount - last.amount) <= FLOWS.tolerance * Math.abs(last.amount);
      });
      if (chain) chain.push(m);
      else chains.push([m]);
    }
    return chains
      .filter((c) => c.length >= least && group.length <= 3 * c.length)
      .map((c) => {
        const last = c.at(-1)!;
        return { key: last.key, name: last.name, account: last.account, amount: Math.abs(last.amount), first: c[0]!.day, last: last.day, next: nextMonth(last.day), count: c.length };
      });
  });
}

/** Tout ce que les mouvements disent, sauf ce qu'il faut en penser. Null tant que rien n'a été lu. */
export function flowsOf(moves: Move[], accounts: Account[], rules: MoveRules, today: string, readOn: string): FlowView | null {
  // Un compte qui n'est plus suivi ne compte pas, mais il explique encore d'où vient un virement.
  const followed = new Set(accounts.filter((a) => !a.hidden && isCurrent(a)).map((a) => a.id));
  const current = sortMoves(moves, accounts.filter(inEuros), rules).filter((m) => followed.has(m.account));
  if (current.length === 0) return null;
  // Le compte le plus utilisé dit depuis quand les mois sont connus : un compte secondaire peut commencer bien avant.
  const counts = new Map<string, { n: number; first: string }>();
  for (const m of current) counts.set(m.account, { n: (counts.get(m.account)?.n ?? 0) + 1, first: counts.get(m.account)?.first ?? m.day });
  const since = [...counts.values()].toSorted((a, b) => b.n - a.n)[0]!.first;

  const long = new Set(accounts.filter((a) => a.pocket === "long").map((a) => a.id));
  const totals = new Map<string, { in: number; out: number; saved: number; invested: number }>();
  const fees: Record<string, number> = {};
  for (let m = today.slice(0, 7); m >= since.slice(0, 7); m = previousMonth(m)) totals.set(m, { in: 0, out: 0, saved: 0, invested: 0 });
  for (const m of current) {
    const month = m.day.slice(0, 7);
    const t = totals.get(month);
    if (!t) continue;
    if (m.nature === "entrée") t.in += cents(m.amount);
    if (m.nature === "sortie") t.out -= cents(m.amount);
    if (m.nature === "épargne") t.saved -= cents(m.amount);
    if (m.nature === "épargne" && m.target && long.has(m.target)) t.invested -= cents(m.amount);
    if (m.nature === "sortie" && FEES.test(plain(m.label))) fees[month] = euros(cents(fees[month] ?? 0) - cents(m.amount));
  }
  const months = [...totals].map(([month, t]) => ({ month, in: euros(t.in), out: euros(t.out), saved: euros(t.saved), invested: euros(t.invested) })).reverse();
  // Les premiers jours d'un mois peuvent être sans mouvement.
  const complete = months.filter(({ month }) => month < today.slice(0, 7) && since <= `${month}-05` && readOn > `${month}-31`).map((m) => m.month);
  const last = months.filter((m) => complete.includes(m.month)).slice(-3);

  const active = (r: Regular) => daysBetween(r.last, today) <= 40;
  const incomes = current.filter((m) => m.nature === "entrée");
  const salary = series(incomes.filter((m) => m.amount >= FLOWS.payFloor), 2).toSorted((a, b) => b.last.slice(0, 7).localeCompare(a.last.slice(0, 7)) || b.amount - a.amount)[0];
  // Une prime ou un treizième mois change le montant : la même contrepartie suffit pour dire que la paie est là.
  const latest = salary && incomes.findLast((m) => m.key === salary.key && m.amount >= salary.amount / 2);
  const paid = latest && latest.day > salary.last ? { ...salary, account: latest.account, last: latest.day, next: nextMonth(latest.day) } : salary;

  return {
    readOn,
    since,
    months,
    complete,
    regulars: series(current.filter((m) => m.nature === "sortie"), 3).filter(active).toSorted((a, b) => b.amount - a.amount),
    pay: paid && daysBetween(paid.last, today) <= 62 ? paid : null,
    observed: last.length < 2 ? null : { income: median(last.map((m) => m.in)), expenses: median(last.map((m) => m.out)), months: last.length },
    fees,
    moves: current.filter((m) => daysBetween(m.day, today) <= FLOWS.recentDays).reverse(),
  };
}

/** Ce que le plan demande de mettre de côté chaque mois. Null quand ce n'est pas encore le moment. */
export function monthlyGesture(plan: Plan | null): { amount: number; to: "réserve" | "placements" } | null {
  const step: StepId | undefined = plan?.steps.find((s) => s.state === "maintenant")?.id;
  if (!plan || plan.capacity <= 0 || step === "dettes") return null;
  // Une étape de côté ne se rappelle pas chaque mois.
  if (plan.cushionMissing > 0 ? isAside(plan, "reserve") : isAside(plan, "pea") || isAside(plan, "investir")) return null;
  return plan.cushionMissing > 0 ? { amount: Math.min(plan.capacity, plan.cushionMissing), to: "réserve" } : { amount: plan.capacity, to: "placements" };
}

/** Depuis la dernière paie, ou depuis le début du mois si MTM ne la connaît pas. */
export const cycleStart = (flows: FlowView, today: string) => (flows.pay && daysBetween(flows.pay.last, today) <= 35 ? flows.pay.last : `${today.slice(0, 7)}-01`);
export function savedSince(flows: FlowView, from: string) {
  const list = flows.moves.filter((m) => m.nature === "épargne" && m.day >= from);
  return { amount: euros(-list.reduce((sum, m) => sum + cents(m.amount), 0)), last: list.find((m) => m.amount < 0)?.day ?? null };
}

/** Mois d'affilée avec un versement vers les placements. Le mois en cours ne casse pas la série tant qu'il n'est pas fini. */
export function investedStreak(flows: FlowView): number {
  const paid = flows.months.map((m) => (m.invested ?? 0) > 0);
  if (!paid.at(-1)) paid.pop();
  const gap = paid.lastIndexOf(false);
  return paid.length - 1 - gap;
}

/** Virements vers un livret que la banque ne transmet pas, depuis son dernier solde noté. */
export function pendingTransfers(flows: FlowView, account: string, since: string) {
  const list = flows.moves.filter((m) => m.target === account && m.day > since);
  return { amount: euros(-list.reduce((sum, m) => sum + cents(m.amount), 0)), last: list[0]?.day ?? null };
}

/** Tout ce que Claude reçoit des mouvements : des totaux par mois, arrondis. Jamais un libellé, un nom ou une date. */
export function describeFlows(flows: FlowView | null): string[] {
  if (!flows) return [];
  const known = flows.months.filter((m) => flows.complete.includes(m.month)).slice(-3);
  if (known.length === 0) return [];
  return ["Mouvements observés sur les comptes, par mois complet :", ...known.map((m) => `- ${m.month} : ${about(m.in)} d'entrées, ${about(m.out)} de sorties, ${about(m.saved)} mis de côté.`)];
}

/** Les livrets et placements où un virement peut être allé. */
export const savingTargets = (accounts: Account[]) => accounts.filter((a) => !a.hidden && inEuros(a) && (isSavings(a.envelope) || a.pocket !== "reserve"));

/** Bilan rédigé par Claude au début du mois suivant. */
export interface MonthReview {
  month: string;
  what: string;
  good: string;
  adjust: string;
}
