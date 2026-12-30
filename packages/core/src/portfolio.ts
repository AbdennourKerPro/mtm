import { Decimal } from "decimal.js";
import type { Closes } from "./active.ts";
import { activeOperations, type Asset, type BalancePayload, type LedgerEvent } from "./events.ts";

export type Pocket = "reserve" | "long" | "court";
export const SAVINGS = ["Livret A", "LEP", "LDDS", "Autre livret"] as const;
export const ENVELOPES = ["Compte courant", ...SAVINGS, "PEA", "PEA-PME", "Compte-titres", "Assurance-vie", "PER", "Crypto"] as const;
export type Envelope = (typeof ENVELOPES)[number];

export const isSavings = (e: Envelope) => (SAVINGS as readonly string[]).includes(e);
/** L'argent disponible à tout moment. Ces comptes se suivent par leur solde, sans saisir chaque mouvement. */
export const isReserve = (e: Envelope) => e === "Compte courant" || isSavings(e);

/** Un compte est un réglage synchronisé, sous la clé "account:<id>". */
export interface Account {
  id: string;
  name: string;
  envelope: Envelope;
  pocket: Pocket;
  /** Compte fermé ou en double : il sort des totaux, son historique reste. */
  hidden?: boolean;
  /** Absent pour l'euro. */
  currency?: string;
  /** Jour du premier versement sur un PEA, AAAA-MM-JJ : son compteur de cinq ans part de là. */
  openedOn?: string;
}
/** Un compte en devise compte dans le total, mais ni dans la réserve ni dans l'argent qui dort : sa valeur en euros bouge. */
export const inEuros = (a: Account) => a.currency === undefined;

export interface Position {
  accountId: string;
  asset: Asset;
  quantity: Decimal;
  /** Prix de revient total en euros, frais d'achat inclus. */
  cost: Decimal;
  /** Prix de revient unitaire moyen pondéré, en euros. */
  unitCost: Decimal;
  /** Dernière clôture connue, en euros. Null : le titre reste compté à son prix de revient. */
  price: { day: string; close: number } | null;
  /** Valeur du jour, ou prix de revient sans cours connu. */
  value: Decimal;
}

export interface Totals {
  cash: Decimal;
  cost: Decimal;
  /** Titres à leur valeur du jour, ou à leur prix de revient sans cours connu. */
  value: Decimal;
  /** Versements moins retraits. */
  contributed: Decimal;
  realized: Decimal;
  dividends: Decimal;
  /** Frais de courtage et frais de compte. */
  fees: Decimal;
  taxes: Decimal;
}

export interface Portfolio {
  positions: Position[];
  accounts: Map<string, Totals>;
  /** Dernier solde constaté, par compte, dans la devise du compte. */
  balances: Map<string, { date: string } & Pick<BalancePayload, "amount" | "currency" | "rate">>;
  /** Opérations impossibles à appliquer, par exemple une vente supérieure à la position. */
  issues: { eventId: string; message: string }[];
}

const zero = new Decimal(0);
export const emptyTotals = (): Totals => ({
  cash: zero,
  cost: zero,
  value: zero,
  contributed: zero,
  realized: zero,
  dividends: zero,
  fees: zero,
  taxes: zero,
});

export function sumTotals(list: Iterable<Totals>): Totals {
  const sum = emptyTotals();
  for (const t of list) for (const k of Object.keys(sum) as (keyof Totals)[]) sum[k] = sum[k].plus(t[k]);
  return sum;
}

/** La dernière clôture connue à une date. */
export function closeAt(closes: Closes[string] | undefined, day: string): Position["price"] {
  const found = closes?.findLast(([d]) => d <= day);
  return found ? { day: found[0], close: found[1] } : null;
}

/**
 * Rejoue le journal. Le prix de revient suit la règle française du prix moyen pondéré :
 * un achat (frais compris) fait bouger la moyenne, une vente la laisse inchangée.
 * `quotes` donne les clôtures en euros par titre du journal, `onDay` reçoit les liquidités et les titres à la fin de chaque jour du journal.
 */
export function computePortfolio(events: Iterable<LedgerEvent>, quotes: Closes = {}, onDay?: (date: string, cash: Decimal, held: Position[]) => void): Portfolio {
  const positions = new Map<string, Position>();
  const accounts = new Map<string, Totals>();
  const balances: Portfolio["balances"] = new Map();
  const issues: Portfolio["issues"] = [];

  let today = "";
  const closeDay = () => {
    if (!onDay || !today) return;
    onDay(today, sumTotals(accounts.values()).cash, [...positions.values()].filter((p) => !p.quantity.isZero()));
  };

  for (const e of activeOperations(events)) {
    if (e.date !== today) {
      closeDay();
      today = e.date;
    }
    const { accountId } = e.payload;
    let t = accounts.get(accountId);
    if (!t) accounts.set(accountId, (t = emptyTotals()));

    if (e.type === "buy" || e.type === "sell" || e.type === "split") {
      const key = JSON.stringify([accountId, e.payload.asset.id]);
      const held = positions.get(key);
      const quantity = held?.quantity ?? zero;
      const cost = held?.cost ?? zero;
      const save = (q: Decimal, c: Decimal) =>
        positions.set(key, { accountId, asset: e.payload.asset, quantity: q, cost: c, unitCost: q.isZero() ? zero : c.div(q), price: null, value: c });

      if (e.type === "split") {
        if (quantity.isZero()) issues.push({ eventId: e.id, message: "Division d'un titre absent du compte" });
        else save(quantity.times(e.payload.ratio), cost);
        continue;
      }
      const rate = new Decimal(e.payload.rate);
      const gross = new Decimal(e.payload.quantity).times(e.payload.price).times(rate);
      const fees = new Decimal(e.payload.fees).times(rate);
      if (e.type === "buy") {
        save(quantity.plus(e.payload.quantity), cost.plus(gross).plus(fees));
        t.cash = t.cash.minus(gross).minus(fees);
      } else {
        if (quantity.lt(e.payload.quantity)) {
          issues.push({ eventId: e.id, message: "Vente supérieure à la quantité détenue : opération ignorée" });
          continue;
        }
        const left = quantity.minus(e.payload.quantity);
        const soldCost = left.isZero() ? cost : cost.times(e.payload.quantity).div(quantity);
        save(left, cost.minus(soldCost));
        t.cash = t.cash.plus(gross).minus(fees);
        t.realized = t.realized.plus(gross).minus(fees).minus(soldCost);
      }
      t.fees = t.fees.plus(fees);
      continue;
    }

    const amount = new Decimal(e.payload.amount).times(e.payload.rate);
    if (e.type === "balance") {
      t.cash = amount;
      balances.set(accountId, { date: e.date, amount: e.payload.amount, currency: e.payload.currency, rate: e.payload.rate });
    } else if (e.type === "deposit") {
      t.cash = t.cash.plus(amount);
      t.contributed = t.contributed.plus(amount);
    } else if (e.type === "withdrawal") {
      t.cash = t.cash.minus(amount);
      t.contributed = t.contributed.minus(amount);
    } else if (e.type === "dividend") {
      t.cash = t.cash.plus(amount);
      t.dividends = t.dividends.plus(amount);
    } else {
      t.cash = t.cash.minus(amount);
      if (e.type === "fee") t.fees = t.fees.plus(amount);
      else t.taxes = t.taxes.plus(amount);
    }
  }

  closeDay();

  const open = [...positions.values()].filter((p) => !p.quantity.isZero());
  for (const p of open) {
    const t = accounts.get(p.accountId)!;
    p.price = closeAt(quotes[p.asset.id], "9999");
    if (p.price) p.value = p.quantity.times(p.price.close);
    t.cost = t.cost.plus(p.cost);
    t.value = t.value.plus(p.value);
  }
  return { positions: open.sort((a, b) => b.value.comparedTo(a.value)), accounts, balances, issues };
}
