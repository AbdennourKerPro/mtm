import { describe, expect, it } from "vitest";
import { ACTIVE, choosePush, type Closes, DEFAULT_NOTIFICATIONS, type Fill, journeyOf, KEY_REFUSED, type Order, type Plan, type Progress, REFERENCE, renderSignal, RULES, type StoredSignal, type Trade, watch, type Watched } from "../src/index.ts";

const today = "2027-03-10";
const lessons = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, 1]));
const progress: Progress = { startedOn: "2027-01-01", lessons, simulationOn: "2027-03-01" };
const order = (id: string, o: Partial<Order> = {}): Order => ({
  id, asset: "AI", quantity: 5, kind: "marché", limit: null, why: "x", horizon: "semaines", placedAt: "2027-03-02T10:00:00Z",
  exits: [{ at: "2027-03-02T10:00:00Z", price: 90 }], broken: [], sale: null, ...o,
});
const bought = { day: "2027-03-02", price: 100 };
const trade = (id: string, fill: Fill | null, o: Partial<Order> = {}): Trade => ({ order: order(id, o), fill });
const closes: Closes = { [REFERENCE]: [["2027-03-09", 30]], AI: [["2027-03-09", 101]] };
function state(more: { progress?: Progress | null; trades?: Trade[]; market?: Partial<Watched["market"]>; plan?: Plan | null; today?: string } = {}): Watched {
  const s = { accounts: [], events: [], progress: more.progress === undefined ? progress : more.progress, trades: more.trades ?? [], plan: more.plan ?? null, today: more.today ?? today };
  const market = { closes, error: null, ...more.market };
  return { ...s, plan: null, market, journey: journeyOf({ ...s, closes: market.closes }), profile: null, rules: RULES, facts: [], news: [], comparison: null, advisedOn: null, tradesReviewed: false, banks: [], progressOn: null, flows: null, review: null, choices: null, values: {} };
}
const keys = (s: Watched, known?: Set<string>) => watch(s, known).map((x) => x.key);
const full = (kind: StoredSignal["kind"], data: StoredSignal["data"], amounts = true) => Object.values(renderSignal({ kind, data }, { amounts })).join(" ");

describe("signaux de la simulation", () => {
  it("se tait sans parcours, ou quand rien n'a bougé", () => {
    expect(keys(state({ progress: null }))).toEqual([]);
    expect(keys(state())).toEqual([]);
    expect(keys(state({ trades: [trade("a", null)] }))).toEqual([]);
  });
  it("raconte un ordre exécuté, puis clôturé", () => {
    const sold = (by: "vente" | "sortie", price: number) => watch(state({ trades: [trade("a", { state: "clos", bought, sold: { day: "2027-03-08", price, by } })] }));
    expect(sold("vente", 110).map((s) => [s.key, s.day])).toEqual([["ordre:a", "2027-03-02"], ["cloture:a", "2027-03-08"]]);
    expect(sold("vente", 110)[1]!.data).toMatchObject({ by: "vente", result: 48, below: 0 });
    expect(sold("sortie", 90)[1]!.data).toMatchObject({ result: -52, below: 0 });
    expect(sold("sortie", 85)[1]!.data).toMatchObject({ result: -77, below: 1 });
    expect(keys(state({ today: "2027-03-23", trades: [trade("a", { state: "clos", bought, sold: { day: "2027-03-08", price: 90, by: "sortie" } })], market: { closes: { [REFERENCE]: [["2027-03-22", 30]] } } }))).toEqual([]);
  });
  it("dit qu'un ordre n'est pas passé, et pourquoi", () => {
    const at = (s: "expiré" | "refusé") => watch(state({ trades: [trade("a", { state: s, bought: null, sold: null })] })).map((x) => full(x.kind, x.data));
    expect(at("expiré")[0]).toMatch(/a expiré .*30 jours/);
    expect(at("refusé")[0]).toMatch(/pas assez de liquidités fictives/);
  });
  it("annonce chaque condition du parcours, puis leur ensemble", () => {
    expect(keys(state({ progress: { startedOn: "2027-01-01", lessons } }))).toEqual(["niveau:simulation"]);
    expect(keys(state({ progress: { startedOn: "2027-01-01", lessons: { 1: 1 } } }))).toEqual([]);
    const long = { ...progress, simulationOn: "2027-01-13" };
    expect(keys(state({ progress: long }))).toEqual(["niveau:semaines"]);
    const past = Array.from({ length: ACTIVE.closed }, (_, i) => trade(`o${i}`, { state: "clos", bought: { day: "2027-01-14", price: 100 }, sold: { day: "2027-01-20", price: 101, by: "vente" } }));
    expect(keys(state({ progress: long, trades: past }))).toEqual(["niveau:ordres", "niveau:semaines"]);
    const ready = state({ progress: long, trades: past, plan: { shortTermCap: 50 } as Plan });
    expect(keys(ready)).toEqual(["niveau:pret"]);
    expect(keys(state({ progress: long, trades: past }), new Set(["niveau:pret"]))).toEqual([]);
    expect(keys(state({ progress: { ...long, realOn: "2026-12-10" } }))).toEqual(["niveau:4"]);
  });
  it("signale des cours qui n'arrivent plus, pas un long week-end", () => {
    const at = (error: string | null, last?: string) => watch(state({ market: { error, closes: last ? { [REFERENCE]: [[last, 30]] } : {} } })).map((s) => [s.key, s.urgency]);
    expect(at("EODHD ne répond pas", "2027-03-05")).toEqual([]);
    expect(at("EODHD ne répond pas", "2027-03-04")).toEqual([["cours:2027-03-04:lecture", "info"]]);
    expect(at(KEY_REFUSED, "2027-03-09")).toEqual([["cours:2027-03-09:clé", "action"]]);
    expect(at(null)).toEqual([["cours:aucun:lecture", "info"]]);
    // Le titre d'un ordre en attente compte autant que le fonds de référence.
    expect(keys(state({ trades: [trade("a", null, { asset: "MC" })], market: { error: "EODHD ne répond pas" } }))).toEqual(["cours:aucun:lecture"]);
  });
  it("n'écrit aucun montant sur l'écran verrouillé, et dit toujours que c'est fictif", () => {
    const sale = { name: "Air Liquide", by: "sortie", price: 85, result: -77, below: 1 };
    expect(full("cloture", sale)).toMatch(/85,00\s€, soit une perte fictive de 77,00\s€, frais compris\. Le titre a ouvert plus bas/);
    for (const [kind, data] of [["ordre", { name: "Air Liquide", quantity: 5, price: 100, exit: 90 }], ["cloture", sale], ["cloture", { ...sale, by: "vente", below: 0 }], ["caduc", { name: "Air Liquide", state: "refusé" }], ["cours", { refused: 0, why: "EODHD ne répond pas" }]] as const) {
      expect(full(kind, data, false)).not.toMatch(/€|undefined|NaN/);
      expect(full(kind, data)).not.toMatch(/undefined|NaN/);
    }
    for (const step of ["simulation", "ordres", "semaines", "pret", "4", "5"]) expect(full("niveau", { step }, false)).not.toMatch(/€|undefined/);
  });
  it("se coupe séparément des leçons", () => {
    const s: StoredSignal = { ...watch(state({ trades: [trade("a", { state: "ouvert", bought, sold: null })] }))[0]!, createdAt: `${today}T08:00:00Z`, readAt: null };
    const now = new Date(`${today}T10:00:00Z`);
    expect(choosePush([s], { ...DEFAULT_NOTIFICATIONS, muted: ["lecons"] }, now, null)?.signal.key).toBe("ordre:a");
    expect(choosePush([s], { ...DEFAULT_NOTIFICATIONS, muted: ["simulation"] }, now, null)).toBeNull();
  });
});
