import { buildPlan, computePortfolio, isSavings, sumTotals } from "@mtm/core";
import { useMemo } from "react";
import type { Snapshot } from "./store.ts";

/** Ce que les comptes suivis disent de l'avancement du plan. */
export function usePlan(store: Snapshot) {
  return useMemo(() => {
    if (!store.profile) return null;
    const { accounts } = computePortfolio(store.events);
    const totals = (keep: (a: Snapshot["accounts"][number]) => boolean) =>
      sumTotals(store.accounts.filter(keep).flatMap((a) => accounts.get(a.id) ?? []));
    const reserves = {
      savings: totals((a) => isSavings(a.envelope)).cash.toNumber(),
      hasLep: store.accounts.some((a) => a.envelope === "LEP"),
      hasPea: store.accounts.some((a) => a.envelope === "PEA"),
      invested: totals((a) => a.pocket === "long").cost.toNumber(),
    };
    return { profile: store.profile, reserves, plan: buildPlan(store.profile, reserves) };
  }, [store.profile, store.events, store.accounts]);
}
export type PlanView = NonNullable<ReturnType<typeof usePlan>>;
