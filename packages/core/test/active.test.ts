import { describe, expect, it } from "vitest";
import { ACTIVE, activeStatus, type Bar, canGoReal, checkOrder, type Closes, engaged, exitOn, type Order, paperView, type Plan, settle, type Trade, trackedAssets } from "../src/index.ts";

const bar = (day: string, open: number, low: number, close: number): Bar => ({ day, open, low, high: Math.max(open, close), close });
const order = (o: Partial<Order> = {}): Order => ({
  id: "o1",
  asset: "AI",
  quantity: 10,
  kind: "marché",
  limit: null,
  why: "Pour apprendre",
  horizon: "semaines",
  placedAt: "2027-01-04T10:00:00Z",
  exits: [{ at: "2027-01-04T10:00:00Z", price: 95 }],
  broken: [],
  sale: null,
  ...o,
});
const CASH = 10_000;
const TODAY = "2027-01-10";

describe("exécution d'un ordre fictif", () => {
  it("prend la clôture du jour avant 17 h 30, la suivante après", () => {
    const bars = [bar("2027-01-04", 100, 90, 101), bar("2027-01-05", 102, 101, 103)];
    expect(settle(order(), null, bars, CASH, TODAY)!.bought).toEqual({ day: "2027-01-04", price: 101 });
    expect(settle(order({ placedAt: "2027-01-04T16:30:00Z" }), null, bars, CASH, TODAY)!.bought).toEqual({ day: "2027-01-05", price: 103 });
  });
  it("attend la limite, à partir de la séance suivante, et prend l'ouverture si elle est meilleure", () => {
    const o = order({ kind: "limite", limit: 98 });
    expect(settle(o, null, [bar("2027-01-04", 100, 90, 101), bar("2027-01-05", 100, 99, 100)], CASH, TODAY)).toBeNull();
    expect(settle(o, null, [bar("2027-01-05", 100, 97, 100)], CASH, TODAY)!.bought!.price).toBe(98);
    expect(settle(o, null, [bar("2027-01-05", 96, 95, 97)], CASH, TODAY)!.bought!.price).toBe(96);
  });
  it("sort au cours prévu, ou à l'ouverture si elle est plus basse", () => {
    const start = bar("2027-01-04", 100, 90, 100);
    expect(settle(order(), null, [start, bar("2027-01-05", 99, 94, 98)], CASH, TODAY)!.sold).toEqual({ day: "2027-01-05", price: 95, by: "sortie" });
    expect(settle(order(), null, [start, bar("2027-01-05", 90, 88, 92)], CASH, TODAY)!.sold!.price).toBe(90);
  });
  it("vend à la clôture qui suit la demande, sauf si le cours de sortie est touché avant", () => {
    const o = order({ sale: { at: "2027-01-05T10:00:00Z", why: "Objectif atteint" } });
    const start = bar("2027-01-04", 100, 99, 100);
    expect(settle(o, null, [start, bar("2027-01-05", 104, 103, 105)], CASH, TODAY)!.sold).toEqual({ day: "2027-01-05", price: 105, by: "vente" });
    expect(settle(o, null, [start, bar("2027-01-05", 104, 94, 105)], CASH, TODAY)!.sold!.by).toBe("sortie");
  });
  it("applique un nouveau cours de sortie à partir de la séance suivante", () => {
    const o = order({ exits: [{ at: "2027-01-04T10:00:00Z", price: 95 }, { at: "2027-01-05T09:00:00Z", price: 98 }] });
    expect([exitOn(o, "2027-01-05"), exitOn(o, "2027-01-06")]).toEqual([95, 98]);
  });
  it("refuse sans liquidités, expire après 30 jours, respecte une annulation", () => {
    const bars = [bar("2027-01-04", 100, 99, 100)];
    expect(settle(order(), null, bars, 1000, TODAY)!.state).toBe("refusé");
    expect(settle(order({ kind: "limite", limit: 50 }), null, bars, CASH, "2027-02-04")!.state).toBe("expiré");
    expect(settle(order({ kind: "limite", limit: 50 }), null, [bar("2027-02-10", 49, 48, 49)], CASH, "2027-02-10")!.state).toBe("expiré");
    expect(settle(order({ cancelled: true }), null, bars, CASH, TODAY)).toBeNull();
  });
  it("redonne le même résultat sur les mêmes séances", () => {
    const bars = [bar("2027-01-04", 100, 99, 100), bar("2027-01-05", 100, 94, 97), bar("2027-01-06", 80, 70, 75)];
    const done = settle(order(), null, bars, CASH, TODAY);
    expect(settle(order(), done, bars, 0, TODAY)).toEqual(done);
    const open = settle(order(), null, bars.slice(0, 1), CASH, TODAY);
    expect(settle(order(), open, bars, 0, TODAY)).toEqual(done);
  });
});

const trade = (o: Partial<Order>, bought: number, sold?: number): Trade => ({
  order: order(o),
  fill: { state: sold === undefined ? "ouvert" : "clos", bought: { day: "2027-01-04", price: bought }, sold: sold === undefined ? null : { day: "2027-01-06", price: sold, by: "vente" } },
});
const closes: Closes = {
  FONDS: [["2027-01-01", 50], ["2027-01-04", 50], ["2027-01-05", 55], ["2027-01-06", 60]],
  AI: [["2027-01-04", 100], ["2027-01-05", 80], ["2027-01-06", 110]],
};

describe("portefeuille fictif", () => {
  it("suit sa valeur, sa plus forte baisse et la même somme sur le fonds de référence", () => {
    const p = paperView([trade({}, 100, 110), trade({ id: "o2", quantity: 5 }, 100)], closes, "2027-01-01", "FONDS");
    expect(p.days.map((d) => d.value)).toEqual([10_000, 9_998, 9_698, 10_147]);
    expect(p).toMatchObject({ cash: 9_597, reference: 12_000, closed: 1, executed: 2, compliant: 2, lastDay: "2027-01-06" });
    expect(p.drawdown).toBeCloseTo(0.0302, 4);
  });
  it("compte une règle dépassée ou un cours de sortie abaissé", () => {
    const lowered = [{ at: "2027-01-04T10:00:00Z", price: 95 }, { at: "2027-01-05T10:00:00Z", price: 90 }];
    const p = paperView([trade({ broken: ["taille"] }, 100), trade({ id: "o2", exits: lowered }, 100), trade({ id: "o3" }, 100)], closes, "2027-01-01", "FONDS");
    expect(p).toMatchObject({ executed: 3, compliant: 1 });
  });
  it("tient sans aucun cours", () => {
    expect(paperView([], {}, "2027-01-01", "FONDS")).toMatchObject({ value: 10_000, reference: null, drawdown: 0, lastDay: null });
  });
  it("mesure la taille d'un ordre et la perte prévue", () => {
    expect(checkOrder(10, 100, 95, 10_000)).toEqual({ amount: 1000, loss: 52, weight: 0.1, broken: [] });
    expect(checkOrder(30, 100, 95, 10_000).broken).toEqual(["perte", "taille"]);
    const held = engaged([trade({}, 100), trade({ id: "o2" }, 100, 110), trade({ id: "o3", asset: "MC" }, 100)], "AI", 120);
    expect(held).toBe(1200);
    expect(checkOrder(10, 100, 95, 10_000, held)).toMatchObject({ weight: 0.22, broken: ["taille"] });
  });
  it("ne suit que les titres utiles", () => {
    expect(trackedAssets([trade({}, 100), trade({ id: "o2", asset: "MC" }, 100, 110), { order: order({ asset: "SU" }), fill: null }], "FONDS")).toEqual(["FONDS", "AI", "SU"]);
  });
});

describe("niveaux", () => {
  const none = { cost: 0, contributed: 0, realized: 0, lastSale: null };
  const lessons = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, 1]));
  const ready = { shortTermCap: 50 } as Plan;
  const good = { ...paperView([], {}, "2027-01-01", "FONDS"), closed: ACTIVE.closed, executed: 12, compliant: 11, drawdown: 0.1 };
  const simulating = { startedOn: "2027-01-01", lessons, simulationOn: "2027-01-01" };
  it("commence à zéro, puis par les bases", () => {
    expect(activeStatus(null, null, null, 0, none, TODAY).level).toBe(0);
    const s = activeStatus({ startedOn: TODAY, lessons: { 1: 0.8, 2: 0.6 } }, null, null, 0, none, TODAY);
    expect(s).toMatchObject({ level: 1, gates: [{ done: false, detail: "1 sur 8" }] });
  });
  it("n'ouvre l'argent réel que si tout est rempli, réserve comprise", () => {
    expect(canGoReal(activeStatus(simulating, good, ready, 1000, none, "2027-02-26"))).toBe(true);
    expect(canGoReal(activeStatus(simulating, good, ready, 1000, none, "2027-02-25"))).toBe(false);
    expect(canGoReal(activeStatus(simulating, good, { shortTermCap: 0 } as Plan, 0, none, "2027-03-26"))).toBe(false);
    for (const bad of [{ closed: 9 }, { compliant: 10 }, { drawdown: 0.15 }]) expect(canGoReal(activeStatus(simulating, { ...good, ...bad }, ready, 1000, none, "2027-03-26"))).toBe(false);
  });
  it("relève le plafond tous les trois mois", () => {
    const real = { ...simulating, realOn: "2027-03-01" };
    const at = (day: string) => activeStatus(real, good, ready, 10_000, none, day);
    expect([at("2027-05-31"), at("2027-06-01"), at("2027-09-01"), at("2028-09-01")].map((s) => [s.level, s.cap])).toEqual([[3, 100], [4, 250], [5, 500], [5, 500]]);
  });
  it("revient quatre semaines à la simulation après une forte perte réelle", () => {
    const real = { ...simulating, realOn: "2027-03-01" };
    const lost = { cost: 0, contributed: 100, realized: -25, lastSale: "2027-04-01" };
    expect(activeStatus(real, good, ready, 10_000, lost, "2027-04-10")).toMatchObject({ level: 2, setbackUntil: "2027-04-29" });
    expect(activeStatus(real, good, ready, 10_000, lost, "2027-04-29").level).toBe(3);
  });
});
