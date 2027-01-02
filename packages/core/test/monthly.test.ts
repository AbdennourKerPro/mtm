import { describe, expect, it } from "vitest";
import {
  type Account, buildPlan, type Choices, computePortfolio, fallOf, flowsOf, type LedgerEvent, monthCard, monthDue, type Move, parseEvent, pathChoices, type Profile, renderSignal, reservesOf, RULES, watch, type Watched, yearReview,
} from "../src/index.ts";

const FUND = { id: "FR001400U5Q4", name: "Fonds monde" };
const accounts: Account[] = [
  { id: "c", name: "Courant", envelope: "Compte courant", pocket: "reserve" },
  { id: "a", name: "Livret A", envelope: "Livret A", pocket: "reserve" },
  { id: "pea", name: "PEA", envelope: "PEA", pocket: "long", openedOn: "2025-06-01" },
];
// Il reste 1 000 € par mois, la réserve est pleine.
const profile: Profile = { income: 2000, expenses: 1000, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const choices: Choices = { ...pathChoices(null), way: "libre", platform: "boursobank", fund: FUND.id, day: 5, openedOn: "2025-06-01" };
let n = 0;
const ev = (type: string, date: string, accountId: string, payload: object) => parseEvent({ id: `r${++n}`, type, date, recordedAt: `${date}T10:00:00.000Z`, deviceId: "tel", payload: { accountId, currency: "EUR", rate: "1", ...payload } });
const buy = (date: string, quantity = "100", fees = "1") => ev("buy", date, "pea", { asset: FUND, quantity, price: "5", fees });
const full = ev("balance", "2025-06-01", "a", { amount: "20000" });
const move = (day: string, amount: number, label: string): Move => ({ account: "c", id: `m${++n}`, day, amount, label, party: null });
const input = (today: string, events: LedgerEvent[], moves: Move[] | null = null, more: Partial<Choices> = {}) => {
  const all = [full, ...events];
  const reserves = reservesOf(accounts, computePortfolio(all));
  return { plan: buildPlan(profile, reserves, RULES), reserves, rules: RULES, choices: { ...choices, ...more }, accounts, events: all, flows: moves && flowsOf([move("2026-01-02", -1, "CB CAFE"), ...moves], accounts, {}, today, today), today };
};
const card = (...args: Parameters<typeof input>) => monthCard(input(...args));

describe("versement du mois", () => {
  it("change de mois une semaine avant la date choisie", () => {
    const events = [buy("2026-10-05")];
    expect(card("2026-12-28", events)).toMatchObject({ month: "2026-12", day: "2026-12-05" });
    expect(card("2026-12-29", events)).toMatchObject({ month: "2027-01", day: "2027-01-05" });
    // Un jour tardif : début janvier, c'est encore le versement de décembre.
    expect(card("2027-01-03", events, null, { day: 25 })).toMatchObject({ month: "2026-12" });
    // Pas de rattrapage avant le tout premier achat.
    expect(card("2027-01-03", [], null, { day: 25 })).toMatchObject({ month: "2027-01" });
  });
  it("suit le virement puis l'achat noté", () => {
    const old = buy("2026-10-05");
    const { plan } = input("2027-01-08", [old]);
    expect(plan.monthlyEquity + plan.monthlySafe).toBe(plan.capacity);
    const sent = [move("2027-01-04", -plan.monthlyEquity, "VIR PEA")];
    expect(card("2027-01-08", [old], [])).toMatchObject({ done: false, fund: { state: "à faire", seen: 0 } });
    expect(card("2027-01-08", [old], sent)).toMatchObject({ done: false, fund: { state: "vu", on: "2027-01-04" } });
    const done = card("2027-01-08", [old, buy("2027-01-06")], sent)!;
    expect(done.fund).toMatchObject({ state: "noté", seen: 501, on: "2027-01-06" });
    if (plan.monthlySafe > 0) {
      expect(done.done).toBe(false);
      // Un petit achat compte, sans faire croire que le montant prévu y est, ni relancer la personne.
      const small = card("2027-01-08", [old, buy("2027-01-06", "2")], [...sent, move("2027-01-04", -plan.monthlySafe, "VIR LIVRET A")])!;
      expect(small).toMatchObject({ done: false, fund: { state: "noté", seen: 11 } });
      expect(monthDue(small, "2027-01-08")).toBe(false);
      expect(card("2027-01-08", [old, buy("2027-01-06", "400")], [...sent, move("2027-01-04", -plan.monthlySafe, "VIR LIVRET A")])).toMatchObject({ done: true, safe: { state: "vu" } });
    }
  });
  it("ne prétend pas voir un virement vers un livret sans lire les mouvements", () => {
    const c = card("2027-01-08", [buy("2026-10-05")])!;
    expect(c.fund!.state).toBe("à faire");
    if (c.safe) expect(c.safe.state).toBe("invisible");
    expect(card("2027-01-08", [buy("2026-10-05"), buy("2027-01-05", "400")])!.done).toBe(true);
  });
  it("n'existe pas avant que le fonds et le jour soient fixés, ni sans PEA", () => {
    expect(card("2027-01-08", [], null, { day: null })).toBeNull();
    expect(card("2027-01-08", [], null, { fund: null })).toBeNull();
    expect(monthCard({ ...input("2027-01-08", []), accounts: accounts.slice(0, 2) })).toBeNull();
  });
  it("laisse quelques jours à un achat automatique", () => {
    const due = (today: string, more: Partial<Choices> = {}, events = [buy("2026-10-05")]) => monthDue(card(today, events, null, more), today);
    expect([due("2027-01-04"), due("2027-01-05"), due("2027-01-19"), due("2027-01-20")]).toEqual([false, true, true, false]);
    expect([due("2027-01-09", { auto: true }), due("2027-01-10", { auto: true })]).toEqual([false, true]);
    expect(due("2027-01-08", {}, [buy("2027-01-06")])).toBe(false);
  });
});

describe("bilan de l'année", () => {
  const review = (today: string, events: LedgerEvent[]) => yearReview(input(today, events));
  it("compte l'année écoulée, du premier achat à son anniversaire", () => {
    const events = [buy("2025-06-10", "100", "2"), buy("2025-07-10"), buy("2025-07-20"), buy("2026-06-10", "100", "9"), ev("fee", "2025-09-01", "pea", { amount: "3" }), ev("fee", "2025-09-01", "c", { amount: "8" })];
    expect(review("2026-06-09", events)).toBeNull();
    expect(review("2026-06-10", events)).toMatchObject({ years: 1, from: "2025-06-10", on: "2026-06-10", fees: 7, invested: 1504, months: 2 });
    expect(review("2027-07-01", events)).toMatchObject({ years: 2, from: "2026-06-10", fees: 9, months: 1 });
    expect(review("2026-06-10", [])).toBeNull();
  });
});

describe("tenir le cap", () => {
  const state = (today: string, events: LedgerEvent[], more: Partial<Watched> = {}): Watched => {
    const i = input(today, events);
    return { today, accounts, events: i.events, profile, plan: i.plan, rules: RULES, facts: [], news: [], comparison: null, advisedOn: null, tradesReviewed: false, banks: [], progress: null, progressOn: null, trades: [], journey: null, market: { closes: {}, error: null }, flows: null, review: null, choices, values: {}, ...more };
  };
  const of = (kind: string, s: Watched) => watch(s).filter((x) => x.kind === kind);
  it("ne dit une baisse qu'au-delà de 10 %, et jamais pour une division du titre", () => {
    expect(fallOf(["2026-09-01", 100], 90.5)).toBeNull();
    expect(fallOf(["2026-09-01", 100], 88)).toBeCloseTo(0.12);
    expect(fallOf(["2026-09-01", 100], 10)).toBeNull();
    expect(fallOf(undefined, 10)).toBeNull();
  });
  it("rappelle la phrase de la personne, sauf sur l'écran verrouillé", () => {
    const market = { closes: {}, error: null, held: { [FUND.id]: [["2027-01-07", 4.4]] as [string, number][] }, highs: { [FUND.id]: ["2026-11-02", 5] as const } };
    const [s] = of("baisse", state("2027-01-08", [buy("2026-10-05")], { market, choices: { ...choices, fall: "Je ne vends pas." } }));
    expect(s).toMatchObject({ key: `baisse:${FUND.id}:2026-11-02`, urgency: "info", data: { percent: 12 } });
    expect(renderSignal(s!, { amounts: true }).text).toContain("« Je ne vends pas. »");
    expect(JSON.stringify(renderSignal(s!, { amounts: false }))).not.toMatch(/Je ne vends|Fonds monde|12/);
    // Une valeur recopiée à la main n'est pas un cours.
    expect(of("baisse", state("2027-01-08", [buy("2026-10-05")], { market, values: market.held }))).toEqual([]);
  });
  it("prévient le jour choisi, et une fois par an", () => {
    const events = [buy("2026-01-05")];
    expect(of("mois", state("2027-01-05", events))).toMatchObject([{ key: "mois:2027-01", day: "2027-01-05", urgency: "action" }]);
    expect(of("annee", state("2027-01-05", events))).toMatchObject([{ key: "annee:2027-01-05", data: { years: 1 } }]);
    expect(of("annee", state("2027-02-10", events))).toEqual([]);
    for (const k of ["mois", "annee"]) for (const s of of(k, state("2027-01-05", events))) for (const amounts of [true, false]) expect(JSON.stringify(renderSignal(s, { amounts }))).not.toMatch(/undefined|NaN|Invalid/);
  });
});
