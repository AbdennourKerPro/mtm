import { describe, expect, it } from "vitest";
import { betterCash, buildPlan, cashOffers, type CashRate, compareCash, type Comparison, describeCash, type Fact, type Profile, renderSignal, type Reserves, RULES, type Rules, savingsLadder, tiersText, yearlyInterest } from "../src/index.ts";

const profile: Profile = { income: 2000, expenses: 1000, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const ladder = (books: NonNullable<Reserves["books"]>, rules: Rules = RULES, p = profile) => {
  const reserves: Reserves = { savings: Object.values(books).reduce((a, b) => a + b, 0), books, hasLep: books.LEP !== undefined, hasPea: false, invested: 0 };
  return savingsLadder(buildPlan(p, reserves, rules), reserves, rules);
};
const read = (more: Partial<CashRate> = {}): Comparison => ({
  platforms: [],
  funds: [],
  cash: [{ id: "revolut", tiers: [{ upTo: null, rate: 4 }], guaranteed: true, source: "https://www.revolut.com/x", readOn: "2027-02-01", ...more }],
});
const ecb = (changedOn: string): Fact[] => [{ id: "bceDepot", value: 2.5, previous: 2.75, changedOn, source: "https://data.ecb.europa.eu/x", readOn: changedOn }];

it("compte les intérêts tranche par tranche", () => {
  const tiers = [{ upTo: 500, rate: 2.25 }, { upTo: null, rate: 0.75 }];
  expect(yearlyInterest(tiers, 400)).toBeCloseTo(9);
  expect(yearlyInterest(tiers, 5000)).toBeCloseTo(45);
  // Au-delà d'un plafond, rien ne rapporte.
  expect(yearlyInterest([{ upTo: 1000, rate: 2 }], 5000)).toBeCloseTo(20);
  expect(tiersText(tiers)).toBe("2,25 % jusqu’à 500 €, puis 0,75 %");
});

describe("comparaison après impôt", () => {
  it("met livrets et comptes rémunérés sur la même somme", () => {
    const { amount, sample, rows } = compareCash(ladder({ "Livret A": 5000 }), null, []);
    expect([amount, sample]).toEqual([5000, false]);
    expect(rows.map((r) => [r.name, Math.round(r.yearly * 10) / 10])).toEqual([["Trade Republic", 94.3], ["Livret A", 85], ["LDDS", 85], ["Revolut", 30.9]]);
    expect(rows[0]!.net).toBeCloseTo(1.8865);
  });
  it("suit l'impôt relevé, et prend un exemple sans réserve visée", () => {
    const pfu: Fact = { id: "pfu", value: 50, source: "https://x.gouv.fr", readOn: "2027-01-02" };
    const { amount, sample, rows } = compareCash(ladder({}, RULES, { ...profile, expenses: 0 }), null, [pfu]);
    expect([amount, sample]).toEqual([5000, true]);
    expect(rows.find((r) => r.name === "Trade Republic")!.yearly).toBeCloseTo(68.75);
  });
});

describe("offre garantie qui dépasse un livret", () => {
  it("ne dit rien aux taux d'aujourd'hui, ni pour une offre garantie en partie", () => {
    expect(betterCash(ladder({ "Livret A": 20_000 }), null, [])).toBeNull();
    expect(betterCash(ladder({ "Livret A": 20_000 }), read({ guaranteed: false }), [])).toBeNull();
  });
  it("compare après impôt, et attend un vrai écart", () => {
    // 4 % deviennent 2,744 % : 1,044 point de plus que le Livret A.
    expect(betterCash(ladder({ "Livret A": 5000 }), read(), [])).toMatchObject({ envelope: "Livret A", rate: 1.7, yearly: expect.closeTo(52.2), net: expect.closeTo(2.744) });
    expect(betterCash(ladder({ "Livret A": 1500 }), read(), [])).toBeNull();
    // 2,4 % affichés rapportent moins que 1,7 % sans impôt.
    expect(betterCash(ladder({ "Livret A": 20_000 }), read({ tiers: [{ upTo: null, rate: 2.4 }] }), [])).toBeNull();
    expect(betterCash(ladder({}), read(), [])).toBeNull();
  });
  it("laisse passer d'abord un livret mieux payé qui a de la place", () => {
    const rich = { ...RULES, lep: { ...RULES.lep, rate: 3 } };
    expect(betterCash(ladder({ "Livret A": 5000, LEP: 100 }, rich), read(), [])).toBeNull();
    expect(betterCash(ladder({ "Livret A": 5000, LEP: 10_000 }, rich), read(), [])).toMatchObject({ envelope: "Livret A" });
  });
  it("se méfie d'un taux relevé avant une décision de la BCE", () => {
    expect(betterCash(ladder({ "Livret A": 5000 }), read(), ecb("2027-02-10"))).toBeNull();
    expect(betterCash(ladder({ "Livret A": 5000 }), read(), ecb("2027-01-10"))).not.toBeNull();
    expect(cashOffers(null, ecb("2027-02-10")).every((o) => o.stale)).toBe(true);
    expect(describeCash(null, ecb("2027-02-10"), RULES).join("\n")).toContain("ce taux a pu bouger");
  });
  it("s'écrit sans montant sur l'écran verrouillé", () => {
    const data = { name: "Revolut", envelope: "Livret A", rate: 1.7, net: 2.74, yearly: 52 };
    expect(renderSignal({ kind: "offre", data }, { amounts: true }).text).toContain("52");
    const quiet = renderSignal({ kind: "offre", data }, { amounts: false });
    expect(quiet.title).toBe("Revolut rapporte plus que ton Livret A, impôt déduit");
    expect(quiet.text).not.toContain("52");
  });
});
