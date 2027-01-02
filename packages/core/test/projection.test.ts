import { describe, expect, it } from "vitest";
import {
  type Account, addMonths, buildPlan, computePortfolio, type FlowView, investedStreak, type LedgerEvent, observedPace, parseEvent, type Plan, type Profile, project, renderSignal, reservesOf, RULES,
  splitOf, watch, type Watched,
} from "../src/index.ts";

const today = "2027-03-10";
const profile: Profile = { income: 2000, expenses: 1000, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const account = (id: string, envelope: Account["envelope"], more: Partial<Account> = {}): Account => ({ id, name: `${envelope} ${id}`, envelope, pocket: envelope === "PEA" ? "long" : "reserve", ...more });
let n = 0;
const balance = (accountId: string, amount: string): LedgerEvent =>
  parseEvent({ id: `e${n++}`, type: "balance", date: today, recordedAt: `${today}T08:00:00.000Z`, deviceId: "banque", payload: { accountId, currency: "EUR", rate: "1", amount } });
const buy = (accountId: string, price: string): LedgerEvent =>
  parseEvent({
    id: `e${n++}`, type: "buy", date: today, recordedAt: `${today}T08:00:00.000Z`, deviceId: "tel",
    payload: { accountId, asset: { id: "FR0000000000", name: "Fonds test", kind: "etf" }, quantity: "1", price, currency: "EUR", rate: "1", fees: "0" },
  });
const deposit = (accountId: string, amount: string): LedgerEvent =>
  parseEvent({ id: `d${n++}`, type: "deposit", date: today, recordedAt: `${today}T07:00:00.000Z`, deviceId: "tel", payload: { accountId, currency: "EUR", rate: "1", amount } });
function setup(accounts: Account[], events: LedgerEvent[], more: Partial<Profile> = {}) {
  const portfolio = computePortfolio(events);
  const reserves = reservesOf(accounts, portfolio);
  const plan = buildPlan({ ...profile, ...more }, reserves);
  return { accounts, events, portfolio, reserves, plan, rules: RULES };
}
const simple = (savings: string, more: Partial<Profile> = {}) => setup([account("c", "Compte courant"), account("a", "Livret A")], [balance("c", "500"), balance("a", savings)], more);
/** Sans intérêts, les comptes se vérifient de tête. */
const flat = { ...RULES, livretA: { ...RULES.livretA, rate: 0 } };

describe("projection", () => {
  it("remplit la réserve, puis répartit comme le plan", () => {
    const p = project({ ...simple("1500"), rules: flat }, 1000)!;
    expect(p.points).toHaveLength(121);
    expect(p.points[0]).toEqual({ month: 0, low: 2000, mid: 2000, high: 2000, placed: 0 });
    // Il manque 1 500 € : un mois entier, puis la moitié du suivant. Sur les 500 € restants, 70 % vont en actions.
    expect([p.cushion, p.invest, p.capped]).toEqual([2, 2, true]);
    expect(p.points[1]!.placed).toBe(0);
    expect(p.points[2]!.placed).toBeCloseTo(350);
    // À 0 %, le total est la somme de départ et des versements.
    expect(p.points[12]!.low).toBeCloseTo(2000 + 12 * 1000);
    expect(p.points[120]!.low).toBeLessThan(p.points[120]!.mid);
    expect(p.points[120]!.mid).toBeLessThan(p.points[120]!.high);
  });
  it("applique le rendement annuel nommé, ni plus ni moins", () => {
    const s = setup([account("a", "Livret A"), account("p", "PEA")], [balance("a", "3000"), deposit("p", "10000"), buy("p", "10000")]);
    // Un euro par mois : presque rien que le rendement.
    const p = project({ ...s, rules: flat }, 1)!;
    expect(p.points[12]!.high - p.points[12]!.low).toBeCloseTo(700, -1);
    expect(p.points[12]!.mid - p.points[12]!.low).toBeCloseTo(400, -1);
    expect(p.invest).toBe(0);
  });
  it("verse les intérêts d'un livret une fois par an, au taux du jour", () => {
    const p = project(simple("10000", { horizon: "court" }), 0.01)!;
    expect(p.points[11]!.low).toBeCloseTo(10500.11);
    expect(p.points[12]!.low).toBeCloseTo(10500.12 + 170, 0);
    // Rien en actions : les trois hypothèses donnent le même chiffre.
    expect(p.invest).toBeNull();
    expect(p.points[120]!.high).toBe(p.points[120]!.low);
  });
  it("ne compte pas d'intérêts au-delà des plafonds, et le dit", () => {
    const p = project(simple("22900", { horizon: "court" }), 1000)!;
    expect(p.capped).toBe(true);
    expect(p.points[12]!.low).toBeLessThan(23_400 + 12_000 + (22_950 + 12_000) * 0.017 + 1);
  });
  it("se tait sans versement, ou tant qu'un crédit cher court", () => {
    expect(project(simple("0"), 0)).toBeNull();
    expect(project(simple("0"), -50)).toBeNull();
    expect(project(simple("0", { costlyDebt: true }), 500)).toBeNull();
  });
  it("dit quand la réserve n'est pas atteinte en dix ans", () => {
    expect(project({ ...simple("0"), rules: flat }, 10)).toMatchObject({ cushion: null, invest: null });
    expect(project(simple("3000"), 10)).toMatchObject({ cushion: 0, invest: 1 });
  });
  it("part du même total que l'accueil, devises et court terme compris", () => {
    const s = setup([account("c", "Compte courant"), account("t", "Compte courant", { currency: "TRY" }), account("x", "Compte-titres", { pocket: "court" }), account("a", "LEP")], [balance("c", "100"), balance("t", "40"), buy("x", "200"), balance("a", "1000")]);
    const total = [...s.portfolio.accounts.values()].reduce((sum, t) => sum + t.cash.plus(t.cost).toNumber(), 0);
    expect(project(s, 100)!.points[0]!.low).toBeCloseTo(total);
  });
});

const flows = (invested: number[], more: Partial<FlowView> = {}): FlowView => {
  const months = invested.map((v, i) => ({ month: addMonths("2026-01-01", 15 - invested.length + i).slice(0, 7), in: 2000, out: 1000, saved: v + 100, invested: v }));
  return { readOn: today, since: "2026-01-01", months, complete: months.slice(0, -1).map((m) => m.month), regulars: [], pay: null, observed: null, fees: {}, moves: [], ...more };
};

describe("rythme observé", () => {
  it("prend la médiane des derniers mois complets, à la dizaine", () => {
    expect(observedPace(flows([0, 300, 304, 900, 0]))).toBe(400);
    expect(observedPace(flows([300, 0]))).toBeNull();
    expect(observedPace(null)).toBeNull();
  });
  it("compte les mois d'affilée, sans juger le mois en cours", () => {
    expect([[100, 0, 100, 100], [100, 100, 0], [0, 0], [100], [0]].map((v) => investedStreak(flows(v)))).toEqual([2, 2, 0, 1, 0]);
  });
  it("garde le bon jour, même en fin de mois", () => {
    expect([addMonths("2027-01-31", 1), addMonths("2024-02-29", 60), addMonths("2026-12-30", 1), addMonths("2026-12-30", 0)]).toEqual(["2027-02-28", "2029-02-28", "2027-01-30", "2026-12-30"]);
  });
});

const invested = (savings: string, placed: string) => setup([account("c", "Compte courant"), account("a", "Livret A"), account("p", "PEA")], [balance("c", "500"), balance("a", savings), buy("p", placed)]);
describe("répartition", () => {
  it("compare les placements à l'argent au-delà de la réserve", () => {
    const at = (savings: string, placed: string) => { const s = invested(savings, placed); return splitOf(s.plan, s.reserves); };
    expect(at("6000", "7000")).toEqual({ target: 70, actual: 70 });
    expect(at("3000", "7000")).toEqual({ target: 70, actual: 100 });
    // Trop tôt, ou réserve à refaire d'abord.
    expect(at("3000", "2000")).toBeNull();
    expect(at("2000", "9000")).toBeNull();
    expect(splitOf({ ...invested("6000", "7000").plan, equityShare: 0 } as Plan, invested("6000", "7000").reserves)).toBeNull();
  });
});

describe("dates et seuils", () => {
  const state = (s: ReturnType<typeof setup>, more: Partial<Watched> = {}): Watched => ({ today, facts: [], news: [], comparison: null, tradesReviewed: false, trades: [], journey: null, market: { closes: {}, error: null }, advisedOn: null, banks: [], progress: null, progressOn: null, flows: null, review: null, choices: null, values: {}, profile, ...s, ...more });
  const of = (kind: string, s: Watched) => watch(s).filter((x) => x.kind === kind);
  it("signale un écart de plus de dix points, une fois par trimestre", () => {
    expect(of("ecart", state(invested("6000", "7000")))).toEqual([]);
    expect(of("ecart", state(invested("3000", "7000")))).toMatchObject([{ key: "ecart:haut:2027-T1", data: { target: 70, actual: 100 } }]);
    expect(of("ecart", state(invested("9000", "2000")))).toMatchObject([{ key: "ecart:bas:2027-T1" }]);
  });
  it("prévient quand un livret approche de son plafond, puis quand il est plein", () => {
    const at = (v: string) => of("plafond", state(simple(v))).map((x) => [x.key, x.data.room]);
    expect(at("20654")).toEqual([]);
    expect(at("20655")).toEqual([["plafond:a:22950:90", 2295]]);
    expect(at("23100")).toEqual([["plafond:a:22950:100", 0]]);
  });
  it("annonce les cinq ans d'un PEA, un mois avant et après", () => {
    const at = (openedOn: string) => of("pea", state(setup([account("p", "PEA", { openedOn })], []))).map((x) => x.data.on);
    expect(at("2022-04-09")).toEqual(["2027-04-09"]);
    expect(at("2022-04-10")).toEqual([]);
    expect(at("2022-02-08")).toEqual(["2027-02-08"]);
    expect(of("pea", state(setup([account("p", "PEA")], [])))).toEqual([]);
  });
  it("rappelle le LEP en janvier seulement, et une date publique trois jours avant", () => {
    expect(of("lep", state(simple("0")))).toEqual([]);
    expect(of("lep", state(simple("0"), { today: "2027-01-02" }))).toMatchObject([{ key: "lep:2027", urgency: "action" }]);
    const news = (day: string | null) => [{ id: "x", title: "Décision de taux", summary: "La BCE se réunit.", day, source: "https://exemple.eu/a", readOn: today }];
    const at = (day: string | null) => of("date", state(simple("0"), { news: news(day) })).map((x) => x.key);
    expect(at("2027-03-13")).toEqual(["date:2027-03-13:https://exemple.eu/a"]);
    expect([at("2027-03-14"), at("2027-03-09"), at(null)]).toEqual([[], [], []]);
  });
  it("constate le versement du mois, puis remarque son arrêt", () => {
    const move = (day: string) => ({ account: "c", id: day, day, amount: -700, label: "VIR PEA", party: null, nature: "épargne" as const, name: "Pea", key: "PEA", target: "p" });
    const s = invested("6000", "7000");
    expect(of("versement", state(s, { flows: flows([700, 700, 700], { moves: [move("2027-03-05")] }) }))).toMatchObject([{ key: "versement:2027-03", day: "2027-03-05", data: { amount: 700, streak: 3 } }]);
    const late = (day: string, readOn = today) => of("oubli", state(s, { flows: flows([700, 700, 0], { readOn, moves: [move(day)] }) })).map((x) => x.key);
    expect(late("2027-02-02")).toEqual(["oubli:2027-02-02"]);
    expect(late("2027-02-03")).toEqual([]);
    expect(late("2027-02-02", "2027-03-07")).toEqual([]);
    // Pendant la réserve, le geste du mois suffit.
    expect(of("versement", state(invested("1000", "7000"), { flows: flows([700, 700], { moves: [move("2027-03-05")] }) }))).toEqual([]);
  });
  it("n'écrit aucun montant sur l'écran verrouillé", () => {
    const text = (kind: Parameters<typeof renderSignal>[0]["kind"], data: Record<string, string | number>) => Object.values(renderSignal({ kind, data }, { amounts: false })).join(" ");
    expect(text("versement", { amount: 700, streak: 3 })).not.toMatch(/700|€/);
    expect(text("plafond", { account: "Livret A", ceiling: 22950, room: 2295 })).not.toMatch(/2\s?295|€/);
  });
});
