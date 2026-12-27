import { activeStatus, type ActiveStatus, type Closes, type Paper, paperView, type Progress, type RealPocket, type Trade } from "./active.ts";
import { activeOperations, type LedgerEvent } from "./events.ts";
import { REFERENCE } from "./market.ts";
import type { Plan } from "./plan.ts";
import { type Account, computePortfolio, sumTotals } from "./portfolio.ts";

export interface Journey {
  paper: Paper | null;
  status: ActiveStatus;
}

/** Où en est le parcours court terme : même calcul sur l'appareil et sur le serveur. */
export function journeyOf(s: { accounts: Account[]; events: LedgerEvent[]; progress: Progress | null; trades: Trade[]; closes: Closes; plan: Plan | null; today: string }): Journey {
  const portfolio = computePortfolio(s.events);
  const totals = (pocket: Account["pocket"]) => sumTotals(s.accounts.filter((a) => a.pocket === pocket).flatMap((a) => portfolio.accounts.get(a.id) ?? []));
  const court = totals("court");
  const ids = new Set(s.accounts.filter((a) => a.pocket === "court").map((a) => a.id));
  let lastSale: string | null = null;
  for (const e of activeOperations(s.events)) if (e.type === "sell" && ids.has(e.payload.accountId)) lastSale = e.date;
  const real: RealPocket = {
    cost: court.cost.toNumber(),
    contributed: court.contributed.toNumber(),
    realized: court.realized.plus(court.dividends).toNumber(),
    lastSale,
  };
  const paper = s.progress?.simulationOn ? paperView(s.trades, s.closes, s.progress.simulationOn, REFERENCE) : null;
  return { paper, status: activeStatus(s.progress, paper, s.plan, totals("long").cost.toNumber(), real, s.today) };
}
