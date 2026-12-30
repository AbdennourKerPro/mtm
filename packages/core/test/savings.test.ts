import { describe, expect, it } from "vitest";
import { bookPhrase, buildPlan, describeLadder, type Profile, type Reserves, RULES, savingsLadder } from "../src/index.ts";

const profile: Profile = { income: 2100, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const modest = { ...profile, taxIncome: 15_000 };
const with_ = (books: NonNullable<Reserves["books"]>): Reserves => ({
  savings: Object.values(books).reduce((a, b) => a + b, 0),
  books,
  hasLep: "LEP" in books,
  hasPea: false,
  invested: 0,
});
const ladder = (books: NonNullable<Reserves["books"]>, p: Profile = profile, rules = RULES) => savingsLadder(buildPlan(p, with_(books), rules), with_(books), rules);
const targets = (l: ReturnType<typeof ladder>) => l.rungs.map((r) => [r.envelope, r.target]);

describe("ordre des livrets", () => {
  it("met tout sur le Livret A sans droit au LEP", () => {
    const l = ladder({ "Livret A": 1000 });
    expect(targets(l)).toEqual([["Livret A", 4500], ["LDDS", 0]]);
    expect([l.next, bookPhrase(l), l.beyond, l.move]).toEqual(["Livret A", "ton Livret A", 0, null]);
  });
  it("commence par le LEP quand on y a droit, même s'il reste à ouvrir", () => {
    const l = ladder({ "Livret A": 1000 }, modest);
    expect(targets(l)[0]).toEqual(["LEP", 4500]);
    expect(bookPhrase(l)).toBe("un LEP, à ouvrir");
    // Rien à déplacer vers un livret qui n'existe pas encore.
    expect(l.move).toBeNull();
  });
  it("propose de déplacer l'argent vers le LEP ouvert, et dit ce que ça rapporte", () => {
    expect(ladder({ LEP: 6000, "Livret A": 5000 }, modest).move).toEqual({ from: "Livret A", to: "LEP", amount: 4000, yearly: 32 });
    expect(ladder({ LEP: 9900, "Livret A": 5000 }, modest).move).toBeNull();
  });
  it("suit les taux lus : un LEP moins payé passe après", () => {
    const rules = { ...RULES, lep: { ...RULES.lep, rate: 1 } };
    expect(ladder({ LEP: 100, "Livret A": 100 }, modest, rules).rungs.map((r) => r.envelope)).toEqual(["Livret A", "LDDS", "LEP"]);
  });
  it("passe au LDDS quand le Livret A est plein, puis dit ce qui dépasse", () => {
    const l = ladder({ "Livret A": 23_100 });
    expect([l.next, bookPhrase(l)]).toEqual(["LDDS", "un LDDS, à ouvrir"]);
    const full = ladder({ "Livret A": 22_950, LDDS: 12_000, "Autre livret": 5000 }, { ...profile, expenses: 15_000 });
    expect([full.next, full.beyond, bookPhrase(full)]).toEqual([null, 45_000 - 5000 - 34_950, null]);
  });
  it("laisse un livret au taux inconnu tel quel", () => {
    const l = ladder({ "Autre livret": 2000 });
    expect(targets(l)).toEqual([["Livret A", 2500], ["LDDS", 0], ["Autre livret", 2000]]);
    expect(describeLadder(l, String).join(" ")).toContain("Autre livret : taux inconnu de MTM");
  });
});
