import { describe, expect, it } from "vitest";
import {
  type Account, buildPlan, computePortfolio, describeFlows, flowsOf, type FlowView, type LedgerEvent, monthlyGesture, type Move, moveRules, nextMonth, NOT_SAVINGS, OTHER_SAVINGS,
  parseEvent, pendingTransfers, type Profile, renderSignal, reservesOf, RULES, savedSince, sortMoves, watch, type Watched,
} from "../src/index.ts";

const account = (id: string, envelope: Account["envelope"], more: Partial<Account> = {}): Account => ({ id, name: `${envelope} ${id}`, envelope, pocket: envelope === "PEA" ? "long" : "reserve", ...more });
const accounts = [account("c", "Compte courant"), account("r", "Compte courant"), account("a", "Livret A")];
let n = 0;
const move = (day: string, amount: number, label: string, more: Partial<Move> = {}): Move => ({ account: "c", id: `m${String(n++).padStart(4, "0")}`, day, amount, label, party: null, ...more });
/** Quatre mois de vie courante, d'octobre à janvier. */
const life = (): Move[] =>
  ["2026-10", "2026-11", "2026-12", "2027-01"].flatMap((m) => [
    move(`${m}-02`, -700, "PRLV SEPA LOYER AGENCE 4512"),
    move(`${m}-05`, -45.5, `PRLV SEPA EDF REF ${m}`, { party: "EDF" }),
    move(`${m}-12`, -300, `CB SUPERMARCHE 12/${m.slice(5)}`),
    move(`${m}-28`, 2000, "VIR SEPA SALAIRE", { party: "ACME SAS" }),
  ]);
const TODAY = "2027-01-30";
const view = (moves: Move[], more: { accounts?: Account[]; rules?: Record<string, string>; today?: string; readOn?: string } = {}) =>
  flowsOf(moves, more.accounts ?? accounts, more.rules ?? {}, more.today ?? TODAY, more.readOn ?? more.today ?? TODAY)!;
const natures = (moves: Move[], rules = {}, list = accounts) => sortMoves(moves, list, rules).map((m) => m.nature);

describe("nature des mouvements", () => {
  it("met de côté un virement entre deux comptes de la personne, à trois jours près", () => {
    expect(natures([move("2027-01-10", -200, "VIR REVOLUT"), move("2027-01-13", 200, "Payment from X", { account: "r" })])).toEqual(["interne", "interne"]);
    expect(natures([move("2027-01-10", -200, "VIR REVOLUT"), move("2027-01-14", 200, "Payment from X", { account: "r" })])).toEqual(["sortie", "entrée"]);
    expect(natures([move("2027-01-10", -200, "ACHAT"), move("2027-01-10", 200, "REMBOURSEMENT")])).toEqual(["sortie", "entrée"]);
  });
  it("n'associe un crédit qu'à un seul débit, le plus proche", () => {
    const list = sortMoves([move("2027-01-08", -50, "A"), move("2027-01-10", -50, "B"), move("2027-01-08", 50, "X", { account: "r" })], accounts);
    expect(list.filter((m) => m.nature === "interne").map((m) => m.label).sort()).toEqual(["A", "X"]);
  });
  it("reconnaît un virement vers un livret, transmis ou non", () => {
    const paired = sortMoves([move("2027-01-10", -600, "VIR X"), move("2027-01-10", 600, "VERSEMENT", { account: "a" })], accounts);
    expect(paired.map((m) => [m.account, m.nature, m.target])).toEqual([["c", "épargne", "a"], ["a", "interne", undefined]]);
    expect(sortMoves([move("2027-01-10", -600, "VIREMENT PERMANENT VERS LIVRET A")], accounts)[0]).toMatchObject({ nature: "épargne", target: "a" });
    // Deux livrets possibles : c'est de l'épargne, mais MTM ne devine pas laquelle.
    expect(sortMoves([move("2027-01-10", -600, "VIR EPARGNE")], [...accounts, account("l", "LDDS")])[0]).not.toHaveProperty("target");
    expect(natures([move("2027-01-10", -600, "VIR EPARGNE")])).toEqual(["épargne"]);
  });
  it("ne prend ni une banque ni un achat pour un livret", () => {
    expect(natures([move("2027-01-10", -80, "PRLV CAISSE D'EPARGNE PRET"), move("2027-01-11", -8, "CB LIVRET A SPIRALE"), move("2027-01-12", -9, "FRAIS TENUE DE COMPTE EPARGNE")])).toEqual(["sortie", "sortie", "sortie"]);
  });
  it("suit d'abord les corrections de la personne", () => {
    const one = [move("2027-01-10", -600, "VIR M DUPONT 88812")];
    expect(sortMoves(one, accounts, { "M DUPONT": "a" })[0]).toMatchObject({ nature: "épargne", target: "a" });
    expect(sortMoves(one, accounts, { "M DUPONT": OTHER_SAVINGS })[0]).toMatchObject({ nature: "épargne" });
    expect(natures([move("2027-01-10", -600, "VIR LIVRET A")], { LIVRET: NOT_SAVINGS })).toEqual(["sortie"]);
    expect(natures([move("2027-01-10", -6, "constructor")], {})).toEqual(["sortie"]);
    expect(moveRules({ X: "a", Y: 3 })).toEqual({ X: "a" });
    expect(moveRules([1])).toEqual({});
  });
});

describe("mois et échéances", () => {
  it("additionne au centime, sans les virements internes ni l'épargne", () => {
    const v = view([...life(), move("2027-01-29", -600, "VIR LIVRET A"), move("2027-01-29", -100, "VIR"), move("2027-01-29", 100, "VIR", { account: "r" }), move("2027-01-29", -0.1, "CB X"), move("2027-01-29", -0.2, "CB Y")]);
    expect(v.months.at(-1)).toEqual({ month: "2027-01", in: 2000, out: 1045.8, saved: 600, invested: 0 });
    expect(v.complete).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(v.observed).toEqual({ income: 2000, expenses: 1045.5, months: 3 });
  });
  it("n'appelle complet ni un mois commencé en route, ni un mois pas encore relu", () => {
    const late = life().filter((m) => m.day >= "2026-10-12");
    expect(view(late).complete).toEqual(["2026-11", "2026-12"]);
    expect(view(life(), { today: "2027-02-01", readOn: "2027-01-31" }).complete).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(view(life(), { today: "2027-02-01" }).complete).toContain("2027-01");
    expect(view(life().filter((m) => m.day >= "2026-12")).observed).toBeNull();
  });
  it("trouve les prélèvements réguliers et la paie", () => {
    const v = view(life());
    expect(v.regulars.map((r) => [r.name, r.amount, r.next, r.count])).toEqual([["Loyer Agence", 700, "2027-02-02", 4], ["Supermarche", 300, "2027-02-12", 4], ["Edf", 45.5, "2027-02-05", 4]]);
    expect(v.pay).toMatchObject({ name: "Acme Sas", amount: 2000, last: "2027-01-28", next: "2027-02-28" });
  });
  it("ignore une échéance arrêtée et des achats fréquents au même endroit", () => {
    const stopped = life().filter((m) => m.party !== "EDF" || m.day < "2026-12-10");
    expect(view(stopped).regulars.map((r) => r.name)).not.toContain("Edf");
    const bakery = Array.from({ length: 60 }, (_, i) => move(new Date(Date.parse("2026-12-01") + i * 86_400_000).toISOString().slice(0, 10), -4 - (i % 5), "CB BOULANGERIE"));
    expect(view([...life(), ...bakery]).regulars.map((r) => r.name)).not.toContain("Boulangerie");
  });
  it("reconnaît une paie dont le libellé porte le nom du mois", () => {
    const named = [["2026-11-28", "NOVEMBRE"], ["2026-12-28", "DÉCEMBRE"], ["2027-01-28", "JANVIER"]].map(([d, m]) => move(d!, 1800, `VIR SALAIRE ${m}`));
    expect(view(named).pay).toMatchObject({ name: "Salaire", count: 3 });
  });
  it("reconnaît la paie malgré une prime, et suit son changement de banque", () => {
    const base = life().filter((m) => m.party !== "ACME SAS" || m.day < "2027");
    expect(view([...base, move("2027-01-28", 3500, "VIR SALAIRE ET PRIME", { party: "ACME SAS" })]).pay).toMatchObject({ last: "2027-01-28", amount: 2000 });
    expect(view([...base, move("2027-01-27", 2010, "SALAIRE", { party: "Acme SAS", account: "r" })]).pay).toMatchObject({ last: "2027-01-27", account: "r" });
  });
  it("garde le bon jour à la fin du mois", () => {
    expect([nextMonth("2027-01-31"), nextMonth("2026-12-28"), nextMonth("2027-02-28")]).toEqual(["2027-02-28", "2027-01-28", "2027-03-28"]);
  });
  it("oublie un compte qui n'est plus suivi, sans compter son argent comme un revenu", () => {
    const v = view([...life(), move("2027-01-20", -900, "VIR", { account: "r" }), move("2027-01-20", 900, "VIR RECU")], { accounts: [accounts[0]!, { ...accounts[1]!, hidden: true }, accounts[2]!] });
    expect(v.months.at(-1)).toMatchObject({ in: 2000, out: 1045.5 });
    expect(flowsOf([], accounts, {}, TODAY, TODAY)).toBeNull();
  });
  it("ne donne à Claude que des totaux arrondis des mois complets", () => {
    const text = describeFlows(view(life())).join("\n");
    expect(text).toMatch(/2026-12 : 2\s000 € d'entrées, 1\s050 € de sorties, 0 € mis de côté/);
    expect(text).not.toMatch(/2027-01|EDF|ACME|Loyer|Supermarche/i);
    expect(describeFlows(null)).toEqual([]);
  });
});

const profile: Profile = { income: 2000, expenses: 1400, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const balance = (accountId: string, amount: string, date = TODAY, deviceId = "banque"): LedgerEvent =>
  parseEvent({ id: `e${n++}`, type: "balance", date, recordedAt: `${date}T08:00:00.000Z`, deviceId, payload: { accountId, currency: "EUR", rate: "1", amount } });
function state(flows: FlowView | null, more: Partial<Watched> = {}): Watched {
  const events = more.events ?? [balance("c", "1000"), balance("a", "1000", "2027-01-15", "tel")];
  const p = more.profile ?? profile;
  return { today: TODAY, facts: [], advisedOn: null, banks: [], progress: null, progressOn: null, rules: RULES, review: null, choices: null, values: {}, news: [], comparison: null, tradesReviewed: false, trades: [], journey: null, market: { closes: {}, error: null }, accounts, ...more, flows, events, profile: p, plan: buildPlan(p, reservesOf(accounts, computePortfolio(events)), RULES) };
}
const of = (kind: string, s: Watched) => watch(s).filter((x) => x.kind === kind);

describe("signaux des mouvements", () => {
  it("propose le geste du mois à la paie, puis le constate", () => {
    const before = state(view(life()));
    expect(monthlyGesture(before.plan)).toEqual({ amount: 600, to: "réserve" });
    expect(of("paie", before)).toMatchObject([{ key: "paie:2027-01", urgency: "action", data: { amount: 600, to: "réserve" } }]);
    expect(of("geste", before)).toEqual([]);
    const after = (v: number) => state(view([...life(), move("2027-01-29", -v, "VIR LIVRET A")]));
    expect(of("paie", after(470))).toMatchObject([{ data: { amount: 130 } }]);
    expect(of("paie", after(480))).toEqual([]);
    expect(of("geste", after(480))).toMatchObject([{ key: "geste:2027-01", day: "2027-01-29", verified: true, data: { amount: 480 } }]);
    // Un virement d'avant la paie appartient au mois précédent.
    expect(savedSince(view([...life(), move("2027-01-20", -600, "VIR LIVRET A")]), "2027-01-28").amount).toBe(0);
  });
  it("ne parle pas d'argent qui dort au moment de la paie", () => {
    const rich = { events: [balance("c", "3500"), balance("a", "1000", TODAY)] };
    expect(of("dort", state(null, rich))).toHaveLength(1);
    expect(of("dort", state(view(life()), rich))).toEqual([]);
    expect(of("dort", state(view(life(), { today: "2027-02-10" }), { ...rich, today: "2027-02-10" }))).toHaveLength(1);
  });
  it("remarque une paie en retard, sauf si la banque n'a pas été relue", () => {
    const at = (today: string, readOn = today) => of("retard", state(view(life(), { today, readOn }), { today }));
    expect(at("2027-03-04")).toEqual([]);
    expect(at("2027-03-05")).toMatchObject([{ key: "retard:2027-02-28" }]);
    expect(at("2027-03-05", "2027-03-01")).toEqual([]);
  });
  it("propose de corriger des dépenses sous-estimées deux mois de suite", () => {
    const declared = (expenses: number) => of("profil", state(view(life()), { profile: { ...profile, expenses } }));
    expect(declared(1000)).toEqual([]);
    expect(declared(900)).toMatchObject([{ key: "profil:2026-12", data: { expenses: 1050, declared: 900 } }]);
  });
  it("signale un prélèvement vraiment nouveau, et les frais du mois", () => {
    const fresh = ["2026-11-25", "2026-12-25", "2027-01-25"].map((d) => move(d, -12.99, "PRLV STREAMFLIX"));
    const v = view([...life(), ...fresh, move("2026-12-31", -6.5, "COTISATION CARTE"), move("2026-12-15", -8, "COMMISSION D'INTERVENTION")]);
    expect(of("regulier", state(v))).toMatchObject([{ data: { name: "Streamflix", amount: 13 } }]);
    expect(of("regulier", state(view([...life().filter((m) => m.day >= "2026-11"), ...fresh])))).toEqual([]);
    expect(of("frais", state(v))).toMatchObject([{ key: "frais:2026-12", data: { amount: 15 } }]);
  });
  it("prévient quand le compte ne couvrira pas les prélèvements avant la paie", () => {
    const s = (amount: string) => of("creux", state(view(life()), { events: [balance("c", amount)] }));
    expect(s("1045.50")).toEqual([]);
    expect(s("900")).toMatchObject([{ key: "creux:2027-02-28", data: { missing: 146, until: "2027-02-28" } }]);
  });
  it("propose le nouveau solde d'un livret que la banque ne transmet pas", () => {
    const v = view([...life(), move("2027-01-14", -50, "VIR LIVRET A"), move("2027-01-29", -600, "VIR LIVRET A")]);
    expect(pendingTransfers(v, "a", "2027-01-15")).toEqual({ amount: 600, last: "2027-01-29" });
    expect(of("virement", state(v))).toMatchObject([{ key: "virement:a:2027-01-29:600", data: { id: "a", amount: 600, balance: "1600.00" } }]);
    expect(of("virement", state(v, { events: [balance("a", "1600", "2027-01-29", "tel")] }))).toEqual([]);
    expect(of("virement", state(v, { events: [balance("a", "1000", "2027-01-15")] }))).toEqual([]);
  });
  it("n'écrit ni montant ni commerçant sur l'écran verrouillé", () => {
    const fresh = ["2026-11-25", "2026-12-25", "2027-01-25"].map((d) => move(d, -12.99, "PRLV STREAMFLIX"));
    const review = { month: "2026-12", what: "Tu as gagné 2 000 €.", good: "Bien.", adjust: "Rien.", writtenOn: TODAY };
    const all = [
      ...watch(state(view([...life(), ...fresh, move("2026-12-31", -6.5, "COTISATION CARTE")]), { events: [balance("c", "100")], profile: { ...profile, expenses: 900 }, review })),
      ...watch(state(view([...life(), move("2027-01-29", -600, "VIR LIVRET A")]))),
      ...watch(state(view(life(), { today: "2027-03-06" }), { today: "2027-03-06" })),
    ].filter((s) => ["paie", "geste", "retard", "profil", "regulier", "frais", "creux", "virement", "bilan"].includes(s.kind));
    expect(new Set(all.map((s) => s.kind)).size).toBe(9);
    for (const s of all) {
      const hidden = renderSignal(s, { amounts: false });
      expect(`${hidden.title} ${hidden.text} ${hidden.label}`).not.toMatch(/€|\d{3}|Streamflix|undefined|NaN|Invalid/);
      expect(JSON.stringify(renderSignal(s, { amounts: true }))).not.toMatch(/undefined|NaN|Invalid/);
    }
    expect(renderSignal({ kind: "bilan", data: { ...review } }, { amounts: true }).title).toBe("Ton bilan de décembre est prêt");
    expect(renderSignal({ kind: "bilan", data: { ...review, month: "2027-04" } }, { amounts: true }).title).toBe("Ton bilan d’avril est prêt");
  });
});
