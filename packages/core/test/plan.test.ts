import { describe, expect, it } from "vitest";
import { buildPlan, lepCeiling, type Profile, type Reserves } from "../src/index.ts";

const profile: Profile = { income: 2400, expenses: 1800, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre" };
const none: Reserves = { savings: 0, hasLep: false, hasPea: false, invested: 0 };
const now = (p: Profile, r: Reserves) => buildPlan(p, r).steps.find((s) => s.state === "maintenant")?.id;

describe("plan du débutant", () => {
  it("chiffre la réserve et le temps pour l'atteindre", () => {
    // 3 × 1800 = 5400 ; il manque 3400 ; à 600 par mois, 5,67 donc 6 mois.
    const plan = buildPlan(profile, { ...none, savings: 2000 });
    expect(plan).toMatchObject({ capacity: 600, cushionTarget: 5400, cushionMissing: 3400, monthsToCushion: 6 });
    expect(plan).toMatchObject({ monthlyEquity: 420, monthlySafe: 180 });
    expect(buildPlan({ ...profile, steady: false }, none).cushionTarget).toBe(10_800);
  });

  it("avance étape par étape", () => {
    expect(now({ ...profile, costlyDebt: true }, none)).toBe("dettes");
    expect(now(profile, none)).toBe("lep");
    const rich = { ...profile, taxIncome: 40_000, taxParts: 1 };
    expect(now(rich, none)).toBe("reserve");
    expect(now(rich, { ...none, savings: 6000 })).toBe("pea");
    expect(now(rich, { ...none, savings: 6000, hasPea: true })).toBe("investir");
    expect(now(rich, { ...none, savings: 6000, hasPea: true, invested: 1000 })).toBeUndefined();
  });

  it("n'ouvre la poche court terme qu'en dernier, et la plafonne à 5 %", () => {
    const court = (p: Profile, r: Reserves) => ({ cap: buildPlan(p, r).shortTermCap, state: buildPlan(p, r).steps.at(-1)!.state });
    expect(court(profile, { ...none, invested: 10_000 })).toEqual({ cap: 0, state: "déconseillé" });
    expect(court(profile, { ...none, savings: 6000, invested: 10_000 })).toEqual({ cap: 500, state: "ensuite" });
    expect(court({ ...profile, costlyDebt: true }, { ...none, savings: 6000, invested: 10_000 }).cap).toBe(0);
  });

  it("ne propose pas d'actions pour un projet proche", () => {
    const plan = buildPlan({ ...profile, horizon: "court", reaction: "racheter" }, { ...none, savings: 6000 });
    expect(plan.monthlyEquity).toBe(0);
    expect(plan.steps.map((s) => s.id)).not.toContain("investir");
    expect(buildPlan({ ...profile, horizon: "moyen", reaction: "racheter" }, none).equityShare).toBe(0.5);
  });

  it("applique les plafonds du LEP publiés pour 2026", () => {
    expect([1, 1.5, 2, 2.5, 3].map(lepCeiling)).toEqual([23_028, 29_177, 35_326, 41_475, 47_624]);
    expect(buildPlan({ ...profile, taxIncome: 23_028, taxParts: 1 }, none).lep).toBe("éligible");
    expect(buildPlan({ ...profile, taxIncome: 23_029, taxParts: 1 }, none).lep).toBe("non éligible");
    expect(buildPlan(profile, none).lep).toBe("à vérifier");
  });

  it("signale des dépenses supérieures aux revenus", () => {
    const plan = buildPlan({ ...profile, expenses: 2500 }, none);
    expect(plan).toMatchObject({ overspending: true, capacity: 0, monthsToCushion: null });
  });
});
