import { describe, expect, it } from "vitest";
import { type Comparison, costOver, isBrand, orderFee, type PlatformFees, type PlatformId, platformRows, rankFunds, rankPlatforms, wayCost, type Wishes } from "../src/index.ts";

const wishes: Wishes = { way: "libre", monthly: 420, newBank: null, auto: null, banks: [] };
const kept = (w: Partial<Wishes>, c: Comparison | null = null) => rankPlatforms(c, { ...wishes, ...w }).kept;
const ids = (w: Partial<Wishes>) => kept(w).map((k) => k.row.id);
const why = (w: Partial<Wishes>, id: PlatformId) => rankPlatforms(null, { ...wishes, ...w }).out.find((o) => o.row.id === id)?.why;

describe("frais cumulés", () => {
  it("additionne les achats, les frais fixes et les frais annuels", () => {
    expect(costOver({ monthly: 100 })).toBe(0);
    expect(costOver({ monthly: 100, perOrder: 1 })).toBe(120);
    expect(costOver({ monthly: 100, perOrder: 1, perMonth: 0.5 }, 1)).toBe(18);
    // 100 € placés un an à 4 %, 1,2 % de frais : un douzième de 1,2 % chaque mois sur un capital qui monte de 100 à 1 217 €.
    expect(costOver({ monthly: 100, yearly: 1.2 }, 1)).toBe(8);
    expect(costOver({ monthly: 420, yearly: 1.2 })).toBeGreaterThan(costOver({ monthly: 420, yearly: 0.59 }));
  });
  it("prend le palier relevé au-dessus du montant", () => {
    const p = platformRows(null).find((r) => r.id === "bourse-direct")!;
    expect([50, 100, 101, 500, 501, 1000, 2000].map((v) => orderFee(p, v))).toEqual([0.5, 0.5, 0.99, 0.99, 1.9, 1.9, 3.8]);
  });
});

describe("tri des plateformes", () => {
  it("trie par frais, puis par nom, et écarte ce qui n'a pas de PEA", () => {
    expect(ids({})).toEqual(["bourse-direct", "boursobank", "fortuneo", "trade-republic", "lcl"]);
    expect(why({}, "revolut")).toBe("Pas de PEA.");
    const list = kept({});
    expect(list.filter((k) => k.cheapest)).toHaveLength(4);
    expect(list.every((k) => k.tied === k.cheapest)).toBe(true);
    expect(list.at(-1)!.cost).toBeGreaterThan(list[0]!.cost + 100);
  });
  it("suit les deux réponses et les banques déjà là", () => {
    expect(ids({ newBank: false })).toEqual(["bourse-direct", "fortuneo", "lcl"]);
    expect(why({ newBank: false }, "boursobank")).toContain("compte bancaire");
    expect(kept({ newBank: false, banks: ["BoursoBank", "LCL"] }).map((k) => [k.row.id, k.mine])).toEqual([["bourse-direct", null], ["boursobank", "actuelle"], ["fortuneo", null], ["lcl", "actuelle"]]);
    expect(kept({ newBank: false, nextBank: "Boursorama" }).find((k) => k.row.id === "boursobank")?.mine).toBe("future");
    expect(ids({ auto: true })).toEqual(["bourse-direct", "trade-republic"]);
    expect(why({ auto: true }, "fortuneo")).toContain("achat automatique");
  });
  it("ne garde que celles qui proposent la façon choisie", () => {
    expect(ids({ way: "maison" })).toEqual(["boursobank"]);
    expect(kept({ way: "maison" })[0]).toMatchObject({ cheapest: true, tied: false, min: 10, source: "https://www.boursobank.com/bourse/plan-epargne" });
    expect(why({ way: "maison", monthly: 5 }, "boursobank")).toContain("au moins 10 €");
    expect(ids({ way: "deleguee" })).toEqual(["boursobank", "lcl"]);
    // Le versement mensuel automatique ne concerne pas ces façons de faire.
    expect(ids({ way: "deleguee", auto: true })).toEqual(["boursobank", "lcl"]);
  });
  it("n'applique un tarif réduit qu'au-dessus de son minimum", () => {
    const cost = (monthly: number) => kept({ monthly }).find((k) => k.row.id === "boursobank")!.cost;
    expect(cost(90)).toBeGreaterThan(costOver({ monthly: 90, yearly: 0.2 }) + 50);
    expect(cost(100)).toBe(costOver({ monthly: 100, yearly: 0.2 }));
  });
  it("complète un ancien relevé, sans compter deux fois les droits de garde", () => {
    const lcl: PlatformFees = { id: "lcl", pea: true, perOrder: 2.5, perMonth: 7.5, how: "Par ordre.", source: "https://www.lcl.fr/tarifs", readOn: "2027-01-28" };
    const row = platformRows({ platforms: [lcl], funds: [] }).find((r) => r.id === "lcl")!;
    expect(row).toMatchObject({ perMonth: 7.5, at100: 0.5, managed: { yearly: 1.65 }, monthly: 10 });
    expect(row.custody).toBeUndefined();
    expect(platformRows(null)).toHaveLength(6);
  });
  it("reconnaît une enseigne, pas un nom voisin", () => {
    expect(isBrand("boursobank", "Boursorama")).toBe(true);
    expect(isBrand("bourse-direct", "Boursorama")).toBe(false);
    expect(isBrand("lcl", "LCL")).toBe(true);
    expect(isBrand("trade-republic", "Trade Republic")).toBe(true);
  });
});

it("chiffre chaque façon au tarif relevé le plus bas", () => {
  const [libre, maison, deleguee] = (["libre", "maison", "deleguee"] as const).map((w) => wayCost(null, w, 420)!);
  expect(libre!.cost).toBeLessThan(maison!.cost);
  expect(maison!.cost).toBeLessThan(deleguee!.cost);
  expect([maison!.at, deleguee!.at]).toEqual(["boursobank", "boursobank"]);
});

it("compare les fonds chez la plateforme choisie", () => {
  const at = (p: PlatformId | null) => rankFunds(null, p, 420).map((r) => [r.fund.isin, r.deal, r.cheapest, r.tied]);
  expect(at("boursobank")).toEqual([["FR001400U5Q4", true, true, false], ["IE0002XZSHO1", false, false, false]]);
  expect(at("trade-republic")).toEqual([["FR001400U5Q4", false, true, true], ["IE0002XZSHO1", false, true, true]]);
  expect(at(null).every(([, , cheapest, tied]) => cheapest && tied)).toBe(true);
});
