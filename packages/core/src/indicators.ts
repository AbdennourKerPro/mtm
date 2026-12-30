import { Decimal } from "decimal.js";
import type { Closes } from "./active.ts";
import { activeOperations, type LedgerEvent } from "./events.ts";
import { RULES, type Rules } from "./rules.ts";
import { closeAt, computePortfolio, type Position } from "./portfolio.ts";

export interface WealthDay {
  /** AAAA-MM-JJ. */
  date: string;
  /** Total des comptes suivis en fin de journée, titres à la valeur du jour si elle est connue. */
  total: Decimal;
  /** Comptes dont le premier solde date de ce jour. */
  added: string[];
  /** Somme de ces premiers soldes : de l'argent qui existait déjà, pas un gain. */
  addedAmount: Decimal;
}

const zero = new Decimal(0);

/** Le total des comptes choisis, jour après jour : les jours où le journal a bougé, et les séances de Bourse où un titre était détenu. */
export function wealthHistory(events: Iterable<LedgerEvent>, accountIds: Iterable<string>, quotes: Closes = {}): WealthDay[] {
  const kept = new Set(accountIds);
  const operations = activeOperations(events).filter((e) => kept.has(e.payload.accountId));
  // Un compte qui commence par un solde existait avant MTM. Un compte qui commence par un versement part de zéro.
  const opened = new Map<string, { date: string; amount: Decimal }>();
  for (const e of operations) {
    const { accountId } = e.payload;
    if (!opened.has(accountId))
      opened.set(accountId, { date: e.date, amount: e.type === "balance" ? new Decimal(e.payload.amount).times(e.payload.rate) : zero });
  }
  const states: { date: string; cash: Decimal; held: Position[] }[] = [];
  computePortfolio(operations, {}, (date, cash, held) => states.push({ date, cash, held }));
  return states.flatMap(({ date, cash, held }, i) => {
    const next = states[i + 1]?.date ?? "9999";
    const sessions = held.flatMap((p) => (quotes[p.asset.id] ?? []).flatMap(([d]) => (d > date && d < next ? [d] : [])));
    return [date, ...[...new Set(sessions)].sort()].map((d): WealthDay => {
      const added = d === date ? [...opened].filter(([, o]) => o.date === d) : [];
      return {
        date: d,
        total: held.reduce((sum, p) => {
          const price = closeAt(quotes[p.asset.id], d);
          return sum.plus(price ? p.quantity.times(price.close) : p.cost);
        }, cash),
        added: added.map(([id]) => id),
        addedAmount: added.reduce((sum, [, o]) => sum.plus(o.amount), zero),
      };
    });
  });
}

/**
 * Ce que le patrimoine a gagné ou perdu depuis une date, ou depuis le début du suivi s'il est plus récent.
 * Le premier solde d'un compte ajouté entre-temps n'est pas compté comme un gain.
 */
export function wealthChange(days: WealthDay[], from: string): { since: string; amount: Decimal } | null {
  const last = days.at(-1);
  if (!last) return null;
  const before = days.findLastIndex((d) => d.date <= from);
  const index = Math.max(0, before);
  const start = days[index]!;
  const added = days.slice(index + 1).reduce((sum, d) => sum.plus(d.addedAmount), zero);
  return { since: before < 0 ? start.date : from, amount: last.total.minus(start.total).minus(added) };
}

/** Un mois de dépenses reste sur le compte courant. Le surplus pourrait rapporter sur un Livret A, dans la limite de son plafond. */
export function idleCash(current: Decimal, livretA: Decimal, monthlyExpenses: number, rules: Rules = RULES) {
  const idle = Decimal.max(0, current.minus(monthlyExpenses));
  const room = Decimal.max(0, new Decimal(rules.livretA.ceiling).minus(livretA));
  return { idle, yearlyInterest: Decimal.min(idle, room).times(rules.livretA.rate).div(100) };
}
