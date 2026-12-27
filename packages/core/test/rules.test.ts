import { describe, expect, it } from "vitest";
import { buildPlan, currentRules, type Fact, mergeFacts, RULES, rulesAreStale } from "../src/index.ts";

const fact = (id: Fact["id"], value: number, readOn = "2027-02-01"): Fact => ({ id, value, readOn, source: "https://exemple.fr" });

describe("règles publiques", () => {
  it("prend les derniers relevés et garde le reste", () => {
    const rules = currentRules([fact("livretATaux", 1.5), fact("lepTaux", 2.3, "2027-02-02")]);
    expect(rules).toMatchObject({ checkedOn: "2027-02-01", livretA: { rate: 1.5, ceiling: 22_950 }, lep: { rate: 2.3, base: 23_028 } });
    expect(currentRules([])).toEqual(RULES);
  });
  it("ignore une valeur invraisemblable", () => {
    expect(currentRules([fact("lepRevenu", 34_000), fact("livretATaux", 170)])).toEqual(RULES);
    expect(mergeFacts([], [fact("livretATaux", Number.NaN), fact("lepPlafond", 100)])).toEqual([]);
  });
  it("retient ce qui a changé, et quand", () => {
    const first = mergeFacts([], [fact("livretATaux", 1.7, "2027-01-31")]);
    expect(first[0]).not.toHaveProperty("previous");
    const second = mergeFacts(first, [fact("livretATaux", 1.5, "2027-02-01")]);
    expect(second[0]).toMatchObject({ value: 1.5, previous: 1.7, changedOn: "2027-02-01" });
    expect(mergeFacts(second, [fact("livretATaux", 1.5, "2027-02-02")])[0]).toMatchObject({ readOn: "2027-02-02", previous: 1.7, changedOn: "2027-02-01" });
  });
  it("change l'éligibilité au LEP quand le plafond de revenu change", () => {
    const profile = { income: 2000, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 23_300, taxParts: 1 } as const;
    const none = { savings: 0, hasLep: false, hasPea: false, invested: 0 };
    expect(buildPlan(profile, none).lep).toBe("non éligible");
    expect(buildPlan(profile, none, currentRules([fact("lepRevenu", 23_400)])).lep).toBe("éligible");
  });
  it("signale un relevé de plus de 35 jours", () => {
    expect(rulesAreStale(RULES, "2027-01-29")).toBe(false);
    expect(rulesAreStale(RULES, "2027-01-30")).toBe(true);
  });
});
