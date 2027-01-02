import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  type Account, buildPlan, type Choices, computePortfolio, type FlowView, flowsOf, type LedgerEvent, manualValues, type Move, noteValue, parseEvent, pathChoices, procedureOf, type Profile, purchaseDraft, purchasePayload, purchaseTotal,
  reconcile, renderSignal, reservesOf, RULES, type SignalKind, statementDue, unknownTransfer, valueDue, waitingTransfer, watch, type Watched, withValues,
} from "../src/index.ts";

const today = "2027-02-12";
const MONDE = "FR001400U5Q4";
const accounts: Account[] = [
  { id: "c", name: "Courant", envelope: "Compte courant", pocket: "reserve" },
  { id: "pea", name: "PEA", envelope: "PEA", pocket: "long" },
];
const choices: Choices = { ...pathChoices(null), way: "libre", platform: "boursobank", fund: MONDE };
let n = 0;
const ev = (type: string, date: string, payload: object, id = `h${++n}`): LedgerEvent =>
  parseEvent({ id, type, date, recordedAt: `${date}T10:00:00.000Z`, deviceId: "tel", payload: { accountId: "pea", currency: "EUR", rate: "1", ...payload } });
const buy = (date: string, quantity: string, price: string, fees = "0", id?: string, asset = { id: MONDE, name: "Fonds monde" }) => ev("buy", date, { asset, quantity, price, fees }, id);
const move = (day: string, amount: number, label: string): Move => ({ account: "c", id: `m${++n}`, day, amount, label, party: null });
const flows = (moves: Move[], rules = {}): FlowView => flowsOf(moves, accounts, rules, today, today)!;
const paid = () => flows([move("2027-01-02", -10, "CB CAFE"), move("2027-02-06", -150, "VIR PEA")]);
const draft = (more = {}) => purchaseDraft({ choices, comparison: null, closes: { [MONDE]: [["2027-02-11", 5]] }, accounts, events: [], flows: paid(), monthly: 200, today, ...more })!;

describe("versement vers le PEA", () => {
  it("attend un achat, noté au plus trois jours avant", () => {
    expect(waitingTransfer(paid(), accounts, [], today)).toEqual({ account: "pea", day: "2027-02-06", amount: 150 });
    expect(waitingTransfer(paid(), accounts, [buy("2027-02-03", "1", "5")], today)).toBeNull();
    expect(waitingTransfer(paid(), accounts, [buy("2027-02-02", "1", "5")], today)).not.toBeNull();
    expect(waitingTransfer(paid(), accounts, [], "2027-03-19")).toBeNull();
    expect(waitingTransfer(null, accounts, [], today)).toBeNull();
  });
  it("demande une seule fois si un virement vers la plateforme est pour le PEA", () => {
    const list = () => [move("2027-01-02", -10, "CB CAFE"), move("2027-02-01", -5, "FRAIS VIREMENT BOURSOBANK"), move("2027-02-06", -150, "VIR BOURSOBANK")];
    const asked = unknownTransfer(flows(list()), choices, accounts)!;
    expect(asked).toMatchObject({ amount: -150 });
    expect(unknownTransfer(flows(list(), { [asked.key]: "pea" }), choices, accounts)).toBeNull();
    expect(unknownTransfer(flows(list(), { [asked.key]: "non" }), choices, accounts)).toBeNull();
    expect(waitingTransfer(flows(list(), { [asked.key]: "pea" }), accounts, [], today)).toMatchObject({ amount: 150 });
    expect(unknownTransfer(flows(list()), { ...choices, platform: null }, accounts)).toBeNull();
    expect(unknownTransfer(flows(list()), choices, [accounts[0]!])).toBeNull();
  });
});

describe("achat préparé", () => {
  it("part du versement vu, du dernier cours et de parts entières", () => {
    const d = draft();
    expect(d).toMatchObject({ account: "pea", day: "2027-02-06", byAmount: false, amount: 150, price: 5, priceOn: "2027-02-11" });
    expect(d.quantity).toBe(Math.floor((150 - d.fees) / 5));
    expect(purchaseTotal(d, { day: today, quantity: new Decimal(29), price: new Decimal(5), fees: new Decimal(1) }, new Decimal(0))).toMatchObject({ total: new Decimal(146), deposit: { amount: new Decimal(150), day: "2027-02-06" } });
  });
  it("ne compte pas deux fois un versement déjà noté, et complète seulement ce qui manque", () => {
    const d = draft({ events: [ev("deposit", "2027-02-07", { amount: "150" })] });
    expect(d.transfer).toBeNull();
    const bought = { day: today, quantity: new Decimal(29), price: new Decimal(5), fees: new Decimal(1) };
    expect(purchaseTotal(d, bought, new Decimal(150)).deposit).toBeNull();
    expect(purchaseTotal(d, bought, new Decimal(100)).deposit).toEqual({ amount: new Decimal(46), day: today });
  });
  it("reste vide sans cours, et null sans fonds ou sans compte", () => {
    expect(draft({ closes: {} })).toMatchObject({ quantity: null, price: null });
    expect(draft({ choices: { ...choices, fund: null } })).toBeNull();
    expect(draft({ accounts: [accounts[0]!] })).toBeNull();
    expect(draft({ flows: null })).toMatchObject({ day: today, amount: 200, transfer: null });
  });
  it("suit un fonds sans cours public par sa valeur saisie", () => {
    const house = { ...choices, way: "maison" as const, fund: "Profil équilibré" };
    const note = (events: LedgerEvent[], closes = {}) => {
      const d = draft({ choices: house, events, closes, flows: null });
      return ev("buy", "2027-02-01", purchasePayload(d, { day: "2027-02-01", amount: new Decimal(100), fees: new Decimal(0) }));
    };
    const first = note([]);
    expect(first.payload).toMatchObject({ asset: { id: "PROFIL ÉQUILIBRÉ", name: "Profil équilibré" }, quantity: "100", price: "1" });
    const p = computePortfolio([first]).positions[0]!;
    const values = noteValue({}, p, 110, "2027-02-10");
    const second = note([first], withValues({}, values));
    expect(new Decimal((second.payload as { quantity: string }).quantity).toDecimalPlaces(2).toNumber()).toBe(90.91);
    expect(computePortfolio([first, { ...second, date: "2027-02-11" }], withValues({}, values)).positions[0]!.value.toDecimalPlaces(2).toNumber()).toBe(210);
  });
});

describe("valeurs saisies à la main", () => {
  it("cèdent la place à un cours de Bourse du même jour ou plus récent", () => {
    const values = manualValues({ A: [["2027-02-03", 3], ["2027-02-01", 1], ["x", 2], ["2027-02-02", -1]], B: "non" });
    expect(values).toEqual({ A: [["2027-02-01", 1], ["2027-02-03", 3]] });
    expect(withValues({ A: [["2027-02-01", 9]] }, values)).toEqual({ A: [["2027-02-01", 9], ["2027-02-03", 3]] });
    expect(manualValues(null)).toEqual({});
  });
  it("se redemandent après un trimestre, jamais pour un titre coté", () => {
    const events = [buy("2026-10-01", "100", "1", "0", undefined, { id: "PROFIL", name: "Profil" }), buy("2026-10-01", "2", "5")];
    const due = (values = {}, unpriced: string[] = []) => valueDue(computePortfolio(events, withValues({}, values)).positions, values, unpriced, events, today)?.asset.id;
    expect(due()).toBe("PROFIL");
    expect(due({ PROFIL: [["2027-02-01", 1.1]] })).toBeUndefined();
    expect(due({ PROFIL: [["2027-02-01", 1.1]] }, [MONDE])).toBe(MONDE);
  });
});

describe("rapprochement avec un relevé", () => {
  const read = (date: string, q: string, price: string, fees: string, id: string) => buy(date, q, price, fees, `csv-${id}`);
  it("corrige une estimation, garde l'identique et signale le reste", () => {
    const noted = [buy("2027-01-05", "30", "5", "1"), buy("2027-02-06", "29", "5", "1"), buy("2027-01-20", "7", "5")];
    const statement = [read("2027-01-05", "30", "5", "1", "1"), read("2027-02-08", "28", "5.1", "1", "2"), read("2027-02-10", "3", "5", "0", "3")];
    const r = reconcile(statement, noted, new Set(noted.map((e) => e.id)));
    expect(r.same.map((e) => e.id)).toEqual(["csv-1"]);
    expect(r.changed).toEqual([{ noted: noted[1], read: statement[1] }]);
    expect(r.fresh.map((e) => e.id)).toEqual(["csv-3"]);
    expect(r.missing).toEqual([noted[2]]);
  });
  it("ne remet jamais une ligne déjà importée, même annulée, ni un autre compte", () => {
    const line = read("2027-01-05", "30", "5", "1", "1");
    const cancelled = { id: "v", type: "void", date: today, recordedAt: `${today}T10:00:00.000Z`, deviceId: "tel", payload: { targetId: line.id } } as LedgerEvent;
    expect(reconcile([line], [line, cancelled], new Set([line.id, "v"]))).toMatchObject({ fresh: [], same: [line], changed: [], missing: [] });
    const elsewhere = { ...buy("2027-01-05", "30", "5", "1") } as Extract<LedgerEvent, { type: "buy" }>;
    const other = { ...elsewhere, payload: { ...elsewhere.payload, accountId: "cto" } };
    expect(reconcile([line], [other], new Set([other.id])).fresh).toEqual([line]);
    expect(reconcile([], [other], new Set())).toEqual({ fresh: [], same: [], changed: [], missing: [] });
  });
  it("se propose une fois par trimestre, s'il y a des achats notés à la main", () => {
    const events = [buy("2026-11-05", "30", "5")];
    const due = (on: string, statementOn: string | null = null, list = events) => statementDue(accounts, list, { ...choices, statementOn }, on)?.quarter;
    expect(due("2026-12-20")).toBeUndefined();
    expect(due("2027-01-05")).toBeUndefined();
    expect(due("2027-01-11")).toBe("2027-01-01");
    expect(due("2027-02-12", "2027-01-12")).toBeUndefined();
    // Rien de nouveau depuis le dernier contrôle.
    expect(due("2027-04-15", "2027-01-12")).toBeUndefined();
    expect(due("2027-04-15", "2027-01-12", [...events, buy("2027-02-05", "3", "5")])).toBe("2027-04-01");
    expect(due("2027-02-12", null, [buy("2026-11-05", "30", "5", "0", "csv-x")])).toBeUndefined();
  });
});

it("annonce ce qu'il reste à noter, sans nom ni montant sur l'écran verrouillé", () => {
  const profile: Profile = { income: 2000, expenses: 0, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
  const events = [buy("2026-10-01", "100", "1", "0", undefined, { id: "PROFIL SECRET", name: "Profil secret" })];
  const view = flows([move("2027-01-02", -10, "CB CAFE"), move("2027-02-05", -150, "VIR BOURSOBANK"), move("2027-02-06", -150, "VIR PEA")]);
  const s: Watched = { today, accounts, events, profile, plan: buildPlan(profile, reservesOf(accounts, computePortfolio(events)), RULES), rules: RULES, facts: [], news: [], comparison: null, advisedOn: null, tradesReviewed: false, banks: [], progress: null, progressOn: null, trades: [], journey: null, market: { closes: {}, error: null }, flows: view, review: null, choices: { ...choices, openedOn: "2022-02-20" }, values: {} };
  const kinds: SignalKind[] = ["achat", "destination", "releve", "valeur"];
  const found = watch(s).filter((x) => kinds.includes(x.kind));
  expect(found.map((x) => x.kind).sort()).toEqual([...kinds].sort());
  for (const x of found) {
    const { title, text } = renderSignal(x, { amounts: false });
    expect(`${title} ${text}`).not.toMatch(/secret|bourso|150|undefined/i);
  }
  // La date donnée dans le parcours suffit pour les cinq ans.
  expect(watch(s).find((x) => x.kind === "pea")).toMatchObject({ data: { on: "2027-02-20" } });
  // Une vieille valeur saisie à la main n'est pas une panne des cours.
  const values = { "PROFIL SECRET": [["2027-01-01", 1.2]] as [string, number][] };
  expect(watch({ ...s, values, market: { closes: {}, error: null, held: values } }).filter((x) => x.kind === "cours")).toEqual([]);
});

it("prend les démarches lues par Claude, sinon celles relevées à la main", () => {
  const read = { id: "lcl" as const, papers: ["x"], open: ["y"], schedule: null, statement: null, source: "https://www.lcl.fr", readOn: today };
  expect(procedureOf([read], "lcl")).toBe(read);
  expect(procedureOf([read], "fortuneo")!.open.length).toBeGreaterThan(0);
  expect(procedureOf(null, "revolut")).toBeNull();
  expect(procedureOf([read], null)).toBeNull();
});
