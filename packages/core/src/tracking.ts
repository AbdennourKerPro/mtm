import { Decimal } from "decimal.js";
import type { Closes } from "./active.ts";
import { type Comparison, fundRows, isBrand, isIsin, purchaseFee } from "./comparison.ts";
import { activeOperations, isDate, type LedgerEvent } from "./events.ts";
import { couldBeTransfer, type FlowView, type SortedMove } from "./flows.ts";
import type { Choices } from "./path.ts";
import type { Account, Position } from "./portfolio.ts";
import { addMonths } from "./projection.ts";
import { daysBetween } from "./rules.ts";

/** Suivi d'un PEA que MTM ne peut pas lire : ce que les virements, un relevé et la personne en disent. */

/** Valeurs saisies à la main, par titre du journal : [jour, valeur d'une part]. Réglage synchronisé, sous la clé « valeurs ». */
export type Values = Closes;
export function manualValues(body: unknown): Values {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return Object.fromEntries(
    Object.entries(body).flatMap(([id, list]) => {
      const kept = Array.isArray(list) ? list.filter((v): v is [string, number] => Array.isArray(v) && isDate(v[0]) && typeof v[1] === "number" && Number.isFinite(v[1]) && v[1] >= 0) : [];
      return kept.length > 0 ? [[id, kept.toSorted((a, b) => a[0].localeCompare(b[0]))]] : [];
    }),
  );
}
/** Un cours de Bourse passe avant une valeur saisie le même jour ou plus tôt. */
export function withValues(closes: Closes, values: Values): Closes {
  const all = { ...closes };
  for (const [id, list] of Object.entries(values)) {
    const last = closes[id]?.at(-1)?.[0] ?? "";
    all[id] = [...(closes[id] ?? []), ...list.filter(([day]) => day > last)];
  }
  return all;
}
/** La valeur affichée vient de la personne, pas de la Bourse. */
export const isManual = (values: Values, p: Position) => p.price !== null && (values[p.asset.id]?.some(([day, v]) => day === p.price!.day && v === p.price!.close) ?? false);

/** Le compte qui reçoit les versements à long terme : le PEA, sinon le premier placement. */
export const longAccount = (accounts: Account[]) => accounts.find((a) => a.pocket === "long" && a.envelope === "PEA") ?? accounts.find((a) => a.pocket === "long") ?? null;

/** Le jour des cinq ans d'un PEA, d'après la date du compte, sinon celle donnée dans le parcours. */
export function fiveYears(account: Account | null, choices: Choices | null): string | null {
  const from = account?.openedOn ?? choices?.openedOn ?? null;
  return from && addMonths(from, 60);
}

export const TRACKING = {
  /** Un achat noté quelques jours avant que le virement soit comptabilisé compte pour lui. */
  before: 3,
  /** Au-delà, un versement sans achat n'est plus une nouvelle. */
  days: 40,
  /** Jours entre une date saisie de mémoire et celle du relevé. */
  slip: 7,
  /** Jours après la fin d'un trimestre où son relevé est disponible. */
  statement: 10,
  /** Jours avant de redemander une valeur saisie à la main. */
  value: 90,
  /** Écart de quantité où une ligne du relevé corrige encore un achat estimé. */
  estimate: 0.25,
} as const;

export interface Transfer {
  account: string;
  day: string;
  amount: number;
}
/** Le dernier versement vers un placement, tant qu'aucun achat n'est noté depuis. */
export function waitingTransfer(flows: FlowView | null, accounts: Account[], events: Iterable<LedgerEvent>, today: string): Transfer | null {
  const long = new Set(accounts.filter((a) => a.pocket === "long").map((a) => a.id));
  const m = flows?.moves.find((x) => x.amount < 0 && x.target !== undefined && long.has(x.target));
  if (!m || daysBetween(m.day, today) > TRACKING.days) return null;
  const bought = activeOperations(events).some((e) => e.type === "buy" && e.payload.accountId === m.target && daysBetween(m.day, e.date) >= -TRACKING.before);
  return bought ? null : { account: m.target!, day: m.day, amount: -m.amount };
}
/** Un virement vers la plateforme choisie que MTM compte encore comme une dépense. La personne le confirme une fois, les suivants suivent. */
export const unknownTransfer = (flows: FlowView | null, choices: Choices | null, accounts: Account[]): SortedMove | null =>
  (choices?.platform && longAccount(accounts) && flows?.moves.find((m) => m.amount < 0 && m.key !== "" && m.nature === "sortie" && !m.ruled && couldBeTransfer(m) && isBrand(choices.platform!, `${m.name} ${m.party ?? ""} ${m.label}`))) || null;

export interface PurchaseDraft {
  account: string;
  asset: { id: string; name: string };
  day: string;
  /** Sans cours public, on note un montant : une part vaut un euro, puis la dernière valeur saisie. */
  byAmount: boolean;
  amount: number;
  /** Quantité estimée. Null sans cours connu. */
  quantity: number | null;
  price: number | null;
  priceOn: string | null;
  fees: number;
  /** Virement vu qui n'a pas encore son versement au journal. */
  transfer: Transfer | null;
}
const plain = (s: string) => s.trim().toUpperCase();
/** L'achat tel que MTM l'imagine, à corriger d'après l'avis d'opéré. Null tant que le fonds n'est pas choisi. */
export function purchaseDraft(i: { choices: Choices; comparison: Comparison | null; closes: Closes; accounts: Account[]; events: Iterable<LedgerEvent>; flows: FlowView | null; monthly: number; today: string }): PurchaseDraft | null {
  const { choices } = i;
  const account = longAccount(i.accounts);
  if (!choices.fund || !account) return null;
  const transfer = waitingTransfer(i.flows, i.accounts, i.events, i.today);
  const operations = activeOperations(i.events);
  // Le versement peut avoir été noté à part : on ne le compte pas deux fois.
  const deposited = transfer && operations.some((e) => e.type === "deposit" && e.payload.accountId === transfer.account && Math.abs(daysBetween(e.date, transfer.day)) <= TRACKING.before);
  const byAmount = choices.way === "maison" || choices.way === "deleguee";
  const id = byAmount ? plain(choices.fund).slice(0, 40) : choices.fund;
  const name = fundRows(i.comparison).find((f) => f.isin === choices.fund)?.name ?? operations.findLast((e) => e.type === "buy" && e.payload.asset.id === id)?.payload.asset?.name ?? choices.fund;
  const last = i.closes[id]?.at(-1) ?? null;
  const amount = transfer?.amount ?? i.monthly;
  const fees = byAmount ? 0 : purchaseFee(i.comparison, choices.platform, choices.fund, amount);
  const price = last?.[1] ?? null;
  return {
    account: transfer?.account ?? account.id,
    asset: { id, name },
    day: transfer?.day ?? i.today,
    byAmount,
    amount,
    // Une Bourse ne vend que des parts entières.
    quantity: byAmount || !price ? null : Math.max(1, Math.floor((amount - fees) / price)),
    price,
    priceOn: last?.[0] ?? null,
    fees,
    transfer: deposited ? null : transfer,
  };
}

type Trade = Extract<LedgerEvent, { type: "buy" | "sell" }>;
const isTrade = (e: LedgerEvent): e is Trade => e.type === "buy" || e.type === "sell";
export interface Reconciled {
  /** Lignes du relevé absentes du journal. */
  fresh: LedgerEvent[];
  /** Déjà au journal, à l'identique ou par un import précédent. */
  same: LedgerEvent[];
  /** Notées à la main avec d'autres chiffres : le relevé fait foi. */
  changed: { noted: LedgerEvent; read: LedgerEvent }[];
  /** Notées sur la période du relevé, mais absentes de celui-ci. */
  missing: LedgerEvent[];
}
const net = (e: Trade) => new Decimal(e.payload.quantity).times(e.payload.price).plus(new Decimal(e.payload.fees).times(e.type === "buy" ? 1 : -1));
const sameAsset = (a: LedgerEvent, b: LedgerEvent) => {
  const [x, y] = [a, b].map((e) => ("asset" in e.payload ? e.payload.asset : undefined));
  return x && y ? plain(x.id) === plain(y.id) || plain(x.name) === plain(y.name) : x === y;
};
/** Une même opération, vue par la personne et par le relevé. */
function couldMatch(noted: LedgerEvent, read: LedgerEvent): boolean {
  if (noted.type !== read.type || Math.abs(daysBetween(noted.date, read.date)) > TRACKING.slip) return false;
  if (isTrade(noted) && isTrade(read)) {
    const ratio = new Decimal(noted.payload.quantity).div(read.payload.quantity).minus(1).abs();
    return sameAsset(noted, read) && ratio.lte(TRACKING.estimate);
  }
  return "amount" in noted.payload && "amount" in read.payload && new Decimal(noted.payload.amount).eq(read.payload.amount);
}
const isSame = (noted: LedgerEvent, read: LedgerEvent) =>
  !isTrade(noted) || !isTrade(read) || (new Decimal(noted.payload.quantity).eq(read.payload.quantity) && net(noted).minus(net(read)).abs().lte("0.05"));

/** Compare un relevé au journal d'un compte. Rien n'est modifié ici. `known` : tous les identifiants déjà enregistrés, même annulés. */
export function reconcile(statement: LedgerEvent[], journal: Iterable<LedgerEvent>, known: ReadonlySet<string>): Reconciled {
  const account = statement[0] && "accountId" in statement[0].payload ? statement[0].payload.accountId : null;
  const noted = activeOperations(journal).filter((e) => "accountId" in e.payload && e.payload.accountId === account && e.type !== "balance" && e.type !== "split");
  const out: Reconciled = { fresh: [], same: [], changed: [], missing: [] };
  const read = statement.filter((e) => (known.has(e.id) ? (out.same.push(e), false) : true));
  const ids = new Set(statement.map((e) => e.id));
  const left = noted.filter((e) => !ids.has(e.id));
  // Les correspondances exactes d'abord : une estimation ne doit pas prendre la place d'une autre ligne.
  for (const exact of [true, false])
    for (const r of [...read]) {
      const found = left
        .filter((n) => couldMatch(n, r) && (!exact || isSame(n, r)))
        .toSorted((a, b) => Math.abs(daysBetween(a.date, r.date)) - Math.abs(daysBetween(b.date, r.date)))[0];
      if (!found) continue;
      left.splice(left.indexOf(found), 1);
      read.splice(read.indexOf(r), 1);
      if (exact) out.same.push(r);
      else out.changed.push({ noted: found, read: r });
    }
  out.fresh = read;
  const days = statement.map((e) => e.date).sort();
  out.missing = left.filter((e) => isTrade(e) && e.date >= days[0]! && e.date <= days.at(-1)!);
  return out;
}

const quarterStart = (day: string) => `${day.slice(0, 4)}-${String(3 * Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1).padStart(2, "0")}-01`;
/** Des achats notés à la main avant ce trimestre, et pas encore comparés à un relevé. Null s'il n'y en a pas. */
export function statementDue(accounts: Account[], events: Iterable<LedgerEvent>, choices: Choices | null, today: string): { account: Account; quarter: string } | null {
  const quarter = quarterStart(today);
  // Les relevés du trimestre écoulé arrivent quelques jours après sa fin.
  if (daysBetween(quarter, today) < TRACKING.statement) return null;
  const from = choices?.statementOn ? quarterStart(choices.statementOn) : "";
  const byHand = activeOperations(events).filter((e) => isTrade(e) && !e.id.startsWith("csv-") && e.date >= from && e.date < quarter);
  const account = accounts.find((a) => a.pocket === "long" && byHand.some((e) => e.payload.accountId === a.id));
  return account ? { account, quarter } : null;
}

/** Un placement sans cours public : sa valeur ne peut venir que de la personne. */
export const byHand = (p: Position, values: Values, unpriced: readonly string[]) => isManual(values, p) || (p.price === null && (!isIsin(p.asset.id) || unpriced.includes(p.asset.id)));
/** Le placement dont la valeur n'a pas été mise à jour depuis un trimestre. */
export function valueDue(positions: Position[], values: Values, unpriced: readonly string[], events: Iterable<LedgerEvent>, today: string): Position | null {
  const operations = activeOperations(events);
  const lastSeen = (p: Position) => values[p.asset.id]?.at(-1)?.[0] ?? operations.find((e) => e.type === "buy" && e.payload.asset.id === p.asset.id)?.date ?? today;
  return positions.find((p) => byHand(p, values, unpriced) && daysBetween(lastSeen(p), today) > TRACKING.value) ?? null;
}
/** Range la valeur totale affichée par la plateforme, ramenée à une part. */
export function noteValue(values: Values, p: Pick<Position, "asset" | "quantity">, total: number, today: string): Values {
  const unit = new Decimal(total).div(p.quantity).toDecimalPlaces(8).toNumber();
  return { ...values, [p.asset.id]: [...(values[p.asset.id] ?? []).filter(([day]) => day < today), [today, unit]] };
}

/** Ce que la personne a corrigé dans l'achat préparé. */
export interface Purchase {
  day: string;
  /** Somme dépensée, frais compris, quand le fonds n'a pas de cours public. */
  amount?: Decimal;
  quantity?: Decimal;
  price?: Decimal;
  fees: Decimal;
}
/** Coût total, et versement à noter avec : celui que MTM a vu, sinon ce qui manque sur le compte. */
export function purchaseTotal(d: PurchaseDraft, p: Purchase, cash: Decimal): { total: Decimal; deposit: { amount: Decimal; day: string } | null } {
  const total = p.amount ?? p.quantity!.times(p.price!).plus(p.fees);
  if (d.transfer) return { total, deposit: { amount: new Decimal(d.transfer.amount), day: d.transfer.day } };
  const missing = total.minus(Decimal.max(0, cash)).toDecimalPlaces(2, Decimal.ROUND_UP);
  return { total, deposit: missing.gt(0) ? { amount: missing, day: p.day } : null };
}
/** L'opération d'achat à enregistrer. */
export function purchasePayload(d: PurchaseDraft, p: Purchase) {
  const unit = p.amount ? new Decimal(d.price ?? 1) : p.price!;
  const quantity = p.amount ? p.amount.minus(p.fees).div(unit).toDecimalPlaces(8) : p.quantity!;
  return { accountId: d.account, currency: "EUR", rate: "1", asset: d.asset, quantity: quantity.toFixed(), price: unit.toFixed(), fees: p.fees.toFixed() };
}
