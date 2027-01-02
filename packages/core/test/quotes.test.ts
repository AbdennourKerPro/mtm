import { describe, expect, it } from "vitest";
import { type Account, buildPlan, type Closes, computePortfolio, describeSituation, type LedgerEvent, parseEvent, type Profile, project, renderSignal, reservesOf, RULES, splitOf, type StoredSignal, watch, type Watched, wealthChange, wealthHistory } from "../src/index.ts";

let n = 0;
const ev = (type: string, date: string, accountId: string, payload: object): LedgerEvent =>
  parseEvent({ id: `q${++n}`, type, date, recordedAt: new Date(1.7e12 + n * 1000).toISOString(), deviceId: "banque", payload: { accountId, currency: "EUR", rate: "1", ...payload } });
const monde = { id: "FR001400U5Q4", name: "Fonds monde" };
const autre = { id: "XS0000000000", name: "Sans cours" };
const quotes: Closes = { [monde.id]: [["2027-03-01", 4.9], ["2027-03-02", 5.1], ["2027-03-03", 5.2], ["2027-03-05", 5.5]] };
const events = [
  ev("balance", "2027-03-01", "livret", { amount: "5000" }),
  ev("deposit", "2027-03-01", "pea", { amount: "1000" }),
  ev("buy", "2027-03-02", "pea", { asset: monde, quantity: "100", price: "5", fees: "2" }),
  ev("buy", "2027-03-04", "pea", { asset: autre, quantity: "2", price: "50", fees: "0" }),
];
const accounts: Account[] = [
  { id: "livret", name: "Livret A", envelope: "Livret A", pocket: "reserve" },
  { id: "pea", name: "PEA", envelope: "PEA", pocket: "long" },
];
const profile: Profile = { income: 2400, expenses: 1000, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre" };

describe("valeur du jour", () => {
  it("compte chaque titre à sa dernière clôture, et au prix de revient sans cours", () => {
    const p = computePortfolio(events, quotes);
    const by = Object.fromEntries(p.positions.map((x) => [x.asset.id, x]));
    expect(by[monde.id]).toMatchObject({ price: { day: "2027-03-05", close: 5.5 } });
    expect(by[monde.id]!.value.toFixed()).toBe("550");
    expect(by[monde.id]!.cost.toFixed()).toBe("502");
    expect(by[autre.id]).toMatchObject({ price: null });
    expect(p.accounts.get("pea")!.value.toFixed()).toBe("650");
    expect(p.accounts.get("pea")!.cost.toFixed()).toBe("602");
    expect(computePortfolio(events).accounts.get("pea")!.value.toFixed()).toBe("602");
  });

  it("fait suivre la courbe à chaque séance, seulement pendant la détention", () => {
    const days = (e: LedgerEvent[]) => wealthHistory(e, ["livret", "pea"], quotes).map((d) => [d.date, d.total.toFixed()]);
    expect(days(events)).toEqual([["2027-03-01", "6000"], ["2027-03-02", "6008"], ["2027-03-03", "6018"], ["2027-03-04", "6018"], ["2027-03-05", "6048"]]);
    // Vendu le 3 : la clôture du 5 ne le concerne plus.
    const sold = [...events.slice(0, 3), ev("sell", "2027-03-03", "pea", { asset: monde, quantity: "100", price: "5.2", fees: "2" })];
    expect(days(sold)).toEqual([["2027-03-01", "6000"], ["2027-03-02", "6008"], ["2027-03-03", "6016"]]);
  });

  it("finit sur le même total que les comptes, et compte la hausse dans l'évolution", () => {
    const history = wealthHistory(events, ["livret", "pea"], quotes);
    const p = computePortfolio(events, quotes);
    const total = [...p.accounts.values()].reduce((s, t) => s + t.cash.plus(t.value).toNumber(), 0);
    expect(history.at(-1)!.total.toNumber()).toBe(total);
    expect(wealthChange(history, "2027-03-02")!.amount.toFixed()).toBe("40");
  });

  it("garde le prix de revient avant le premier cours connu", () => {
    const late = { [monde.id]: [["2027-03-05", 5.5]] } as Closes;
    expect(wealthHistory(events.slice(0, 3), ["livret", "pea"], late).map((d) => d.total.toFixed())).toEqual(["6000", "6000", "6048"]);
  });

  it("suit une division de titre", () => {
    const split = [...events.slice(0, 3), ev("split", "2027-03-05", "pea", { asset: monde, ratio: "2" })];
    const p = computePortfolio(split, { [monde.id]: [["2027-03-03", 5.2], ["2027-03-05", 2.75]] });
    expect(p.positions[0]!.value.toFixed()).toBe("550");
  });

  it("sert à la répartition et à la projection, jamais au plafond du court terme", () => {
    const double = { [monde.id]: [["2027-03-05", 10]] } as Closes;
    const [cost, market] = [computePortfolio(events), computePortfolio(events, double)].map((p) => ({ p, r: reservesOf(accounts, p) }));
    expect(market!.r).toMatchObject({ invested: 602, placed: 1100 });
    expect(cost!.r).toMatchObject({ invested: 602, placed: 602 });
    const plan = buildPlan(profile, market!.r, RULES);
    expect(plan).toEqual(buildPlan(profile, cost!.r, RULES));
    const rich = { ...plan, equityShare: 0.5, cushionMissing: 0, cushionTarget: 1000, capacity: 100 };
    expect(splitOf(rich, market!.r)!.actual).toBeGreaterThan(splitOf(rich, cost!.r)!.actual);
    const start = (p: typeof market) => project({ accounts, portfolio: p!.p, plan, rules: RULES }, 100)!.points[0]!.mid;
    expect(start(market) - start(cost)).toBeCloseTo(498);
  });

  it("donne à Claude des totaux arrondis, sans nom ni code de titre", () => {
    const text = describeSituation(accounts, events, profile, "2027-03-05", RULES, quotes);
    expect(text).toContain("600 € investis au prix d'achat");
    expect(text).toContain("Valeur au dernier cours de clôture : 650 €");
    expect(text).not.toMatch(/Fonds monde|FR001400U5Q4|Sans cours/);
    expect(describeSituation(accounts, events, profile, "2027-03-05", RULES)).toContain("La valeur du jour n'est pas connue");
  });
});

describe("cours des placements qui n'arrivent plus", () => {
  const state = (today: string, error: string | null, held: Closes): Watched => ({
    today, facts: [], news: [], comparison: null, advisedOn: null, tradesReviewed: false, banks: [], progress: null, progressOn: null, flows: null, review: null, choices: null, values: {}, trades: [], journey: null,
    rules: RULES, accounts, events, profile: null, plan: null, market: { closes: {}, error, held },
  });
  const prices = (s: Watched) => watch(s).filter((x) => x.kind === "cours");
  it("prévient sans parler de simulation, et renvoie vers les comptes", () => {
    expect(prices(state("2027-03-10", null, quotes))).toEqual([]);
    const [late] = prices(state("2027-03-11", null, quotes));
    expect(late).toMatchObject({ key: "cours:2027-03-05:lecture", urgency: "info", data: { held: 1, real: 1 } });
    const shown = renderSignal(late as StoredSignal, { amounts: true });
    expect(shown.text).toContain("tes placements gardent leur dernière valeur connue");
    expect(shown.text).not.toContain("fictifs");
    expect(shown.link).toBe("/comptes");
  });
  it("demande un geste si la clé est refusée, mais ignore un titre jamais trouvé", () => {
    expect(prices(state("2027-03-05", "EODHD refuse la clé de MTM", quotes))[0]).toMatchObject({ urgency: "action" });
    expect(prices(state("2027-04-30", null, {}))).toEqual([]);
  });
});
