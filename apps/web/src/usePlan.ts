import { buildPlan, computePortfolio, reservesOf } from "@mtm/core";
import { useMemo } from "react";
import type { Snapshot } from "./store.ts";

/** Ce que les comptes suivis disent de l'avancement du plan. */
export function usePlan(store: Snapshot) {
  return useMemo(() => {
    if (!store.profile) return null;
    const reserves = reservesOf(store.accounts, computePortfolio(store.events, store.quotes));
    return { profile: store.profile, reserves, plan: buildPlan(store.profile, reserves, store.rules), rules: store.rules };
  }, [store.profile, store.events, store.accounts, store.rules, store.quotes]);
}
export type PlanView = NonNullable<ReturnType<typeof usePlan>>;
