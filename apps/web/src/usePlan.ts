import { asideSteps, buildPlan, computePortfolio, type PathContext, pathOf, reservesOf } from "@mtm/core";
import { useMemo } from "react";
import type { Snapshot } from "./store.ts";

/** Ce que les comptes suivis disent de l'avancement du plan, et le geste où en est la personne. */
export function usePlan(store: Snapshot) {
  const today = new Date().toLocaleDateString("sv-SE");
  return useMemo(() => {
    if (!store.profile) return null;
    const reserves = reservesOf(store.accounts, computePortfolio(store.events, store.quotes));
    const { profile, rules, choices } = store;
    const plan = buildPlan(profile, reserves, rules, asideSteps(choices, today));
    const context: PathContext = { plan, reserves, rules, choices };
    return { ...context, profile, path: pathOf(plan, choices, reserves, store.advice?.flows ?? null), context };
  }, [store.profile, store.events, store.accounts, store.rules, store.quotes, store.choices, store.advice?.flows, today]);
}
export type PlanView = NonNullable<ReturnType<typeof usePlan>>;
