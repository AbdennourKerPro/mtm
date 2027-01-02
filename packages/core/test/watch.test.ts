import { describe, expect, it } from "vitest";
import { asideSteps, type Account, type BankConnection, buildPlan, choosePush, computePortfolio, DEFAULT_NOTIFICATIONS, describeSignals, isQuiet, type LedgerEvent, notificationSettings, parseEvent, pathChoices, pressing, type Profile, renderSignal, reservesOf, RULES, type StoredSignal, watch, type Watched } from "../src/index.ts";

const today = "2027-03-10";
const profile: Profile = { income: 2400, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const account = (id: string, envelope: Account["envelope"]): Account => ({ id, name: `${envelope} test`, envelope, pocket: "reserve" });
let n = 0;
const balance = (accountId: string, amount: string, date = today, deviceId = "banque"): LedgerEvent =>
  parseEvent({ id: `e${n++}`, type: "balance", date, recordedAt: `${date}T08:00:00.000Z`, deviceId, payload: { accountId, currency: "EUR", rate: "1", amount } });
const bank = (more: Partial<BankConnection> = {}): BankConnection => ({ id: "s", bank: "LCL", validUntil: "2027-06-24T10:00:00Z", fetchedAt: `${today}T06:00:00Z`, error: null, accounts: ["c"], skipped: [], moves: false, movesAt: null, ...more });
const state = (more: Partial<Watched> = {}): Watched => {
  const accounts = more.accounts ?? [account("c", "Compte courant"), account("a", "Livret A")];
  const events = more.events ?? [balance("c", "1000"), balance("a", "1000")];
  const p = more.profile === undefined ? profile : more.profile;
  const plan = p && buildPlan(p, reservesOf(accounts, computePortfolio(events)), RULES, more.choices ? asideSteps(more.choices, more.today ?? today) : []);
  return { today, facts: [], advisedOn: null, banks: [], progress: null, progressOn: null, flows: null, review: null, choices: null, values: {}, news: [], comparison: null, tradesReviewed: false, trades: [], journey: null, market: { closes: {}, error: null }, rules: RULES, ...more, accounts, events, profile: p, plan };
};
const keys = (s: Watched, known?: Set<string>) => watch(s, known).map((x) => x.key);

describe("signaux", () => {
  it("ne dit rien quand rien ne mérite de l'être", () => {
    expect(keys(state())).toEqual([]);
    expect(keys(state({ profile: null, accounts: [], events: [] }))).toEqual([]);
  });

  it("annonce le plus haut palier de la réserve, sans jamais redescendre", () => {
    const at = (amount: string, known?: Set<string>) => keys(state({ events: [balance("a", amount)] }), known);
    expect(at("1124")).toEqual([]);
    expect(at("1125")).toEqual(["reserve:25"]);
    expect(at("3400")).toEqual(["reserve:75"]);
    expect(at("1200", new Set(["reserve:75"]))).toEqual([]);
    expect(at("4500")).toEqual(["etape:reserve"]);
    expect(at("4000", new Set(["etape:reserve"]))).toEqual([]);
  });

  it("repère l'argent qui dort, une fois par mois, seulement s'il y a un livret où le mettre", () => {
    const rich = { events: [balance("c", "2700.90"), balance("a", "100")] };
    const [s] = watch(state(rich));
    expect(s).toMatchObject({ key: "dort:2027-03", urgency: "action", data: { amount: 1200, interest: 20 } });
    expect(keys(state({ events: [balance("c", "1999"), balance("a", "100")] }))).toEqual([]);
    expect(keys(state({ ...rich, accounts: [account("c", "Compte courant")] }))).toEqual([]);
    // Une devise étrangère n'est pas une réserve à déplacer.
    expect(keys(state({ ...rich, accounts: [{ ...account("c", "Compte courant"), currency: "TRY" }, account("a", "Livret A")] })).filter((k) => k.startsWith("dort"))).toEqual([]);
    expect(keys(state({ ...rich, profile: { ...profile, costlyDebt: true } }))).toEqual([]);
    expect(keys(state({ events: [balance("c", "2700"), balance("a", "22950")] }))).toEqual(["etape:reserve", "plafond:a:22950:100"]);
  });

  it("signale une offre garantie qui dépasse un livret, sans la nommer à l'assistant", () => {
    const cash = [{ id: "revolut" as const, tiers: [{ upTo: null, rate: 4 }], guaranteed: true, source: "https://www.revolut.com/x", readOn: today }];
    const s = state({ events: [balance("a", "4000")], comparison: { platforms: [], funds: [], cash } });
    const offer = watch(s).find((x) => x.kind === "offre")!;
    expect(offer).toMatchObject({ key: "offre:revolut:2.74:Livret A:1.7", urgency: "info", data: { name: "Revolut", yearly: 42 } });
    expect(describeSignals([{ ...offer, createdAt: today, readAt: null }], s.accounts).join("\n")).not.toContain("Revolut");
    expect(keys({ ...s, comparison: null }).filter((k) => k.startsWith("offre"))).toEqual([]);
  });

  it("prévient avant la fin d'un accord, puis le jour venu", () => {
    const left = (validUntil: string, more = {}) => keys(state({ banks: [bank({ validUntil, ...more })] }));
    expect(left("2027-03-25T10:00:00Z")).toEqual([]);
    expect(left("2027-03-24T10:00:00Z")).toEqual(["accord:LCL:2027-03-24:14"]);
    expect(left("2027-03-13T10:00:00Z")).toEqual(["accord:LCL:2027-03-13:3"]);
    expect(left("2027-03-10T10:00:00Z")).toEqual(["accord:LCL:2027-03-10:0"]);
    // Accord coupé plus tôt que prévu : urgent, et rien d'autre à dire sur le silence de la banque.
    expect(watch(state({ banks: [bank({ error: "expiré", fetchedAt: "2027-02-01T06:00:00Z" })] }))).toMatchObject([{ key: "accord:LCL:2027-06-24:0", urgency: "urgent" }]);
  });

  it("remarque une banque muette et un solde saisi il y a longtemps", () => {
    expect(keys(state({ banks: [bank({ fetchedAt: "2027-03-08T06:00:00Z" })] }))).toEqual([]);
    expect(keys(state({ banks: [bank({ fetchedAt: "2027-03-07T06:00:00Z", error: "échec" })] }))).toEqual(["muette:LCL:2027-03-07"]);
    const old = (device: string) => keys(state({ events: [balance("c", "100"), balance("a", "1000", "2027-02-01", device)] }));
    expect(old("telephone")).toEqual(["pointage:a:2027-03"]);
    expect(old("banque")).toEqual([]);
  });

  it("rappelle la leçon suivante chaque semaine, trois fois au plus", () => {
    const after = (progressOn: string, more = {}) => watch(state({ progressOn, progress: { startedOn: "2027-01-01", lessons: { 1: 1, 2: 0.5 }, ...more } }));
    expect(after("2027-03-04")).toEqual([]);
    expect(after("2027-03-03")).toMatchObject([{ key: "lecon:2027-03-03:1", data: { number: 2 } }]);
    expect(after("2027-02-17")).toMatchObject([{ key: "lecon:2027-02-17:3" }]);
    expect(after("2027-02-10")).toEqual([]);
    expect(after("2027-03-03", { simulationOn: "2027-03-01" })).toEqual([]);
  });

  it("n'écrit aucun montant sur l'écran verrouillé", () => {
    const all = [
      ...watch(state({ events: [balance("c", "2700"), balance("a", "1200", "2027-01-05", "x")], banks: [bank({ validUntil: "2027-03-12T10:00:00Z", fetchedAt: "2027-03-01T10:00:00Z" })], advisedOn: "2027-03-08", progressOn: "2027-03-01", progress: { startedOn: "2027-01-01", lessons: {} } })),
      ...watch(state({ events: [balance("a", "9000")], accounts: [account("a", "LEP")] })),
    ];
    expect(new Set(all.map((s) => s.kind))).toEqual(new Set(["reserve", "dort", "conseils", "accord", "muette", "pointage", "lecon", "etape", "plafond"]));
    for (const s of all) {
      const shown = renderSignal(s, { amounts: false });
      expect(`${shown.title} ${shown.text}`).not.toMatch(/€|undefined|NaN|Invalid/);
      expect(shown.link).toMatch(/^\//);
      expect(JSON.stringify(renderSignal(s, { amounts: true }))).not.toMatch(/undefined|NaN|Invalid/);
    }
  });

  it("annonce un taux qui a bougé, avec les deux valeurs", () => {
    const [s] = watch(state({ facts: [{ id: "livretATaux", value: 1.5, previous: 1.7, changedOn: "2027-03-01", source: "https://www.banque-france.fr/x", readOn: today }] }));
    expect(s).toMatchObject({ key: "taux:livretATaux:2027-03-01", day: "2027-03-01" });
    expect(renderSignal(s!, { amounts: false }).title).toBe("Taux du Livret A : 1,5 %, au lieu de 1,7 %");
  });
});

describe("choix de la notification", () => {
  const signal = (key: string, more: Partial<StoredSignal> = {}): StoredSignal => ({ key, kind: "conseils", day: today, urgency: "info", verified: false, data: {}, createdAt: `${today}T06:00:00Z`, readAt: null, ...more });
  const noon = new Date(`${today}T11:00:00Z`);
  const pick = (list: StoredSignal[], more: { settings?: object; now?: Date; last?: string } = {}) => choosePush(list, { ...DEFAULT_NOTIFICATIONS, ...more.settings }, more.now ?? noon, more.last ?? null);
  const info = signal("info");
  const action = signal("action", { kind: "dort", urgency: "action" });
  const urgent = signal("urgent", { kind: "accord", urgency: "urgent" });

  it("envoie la plus importante et compte les autres", () => {
    expect(pick([])).toBeNull();
    expect(pick([info, action])).toMatchObject({ signal: { key: "action" }, others: 1 });
    expect(pick([info, action, urgent])).toMatchObject({ signal: { key: "urgent" }, others: 2 });
  });
  it("s'en tient à une par jour, sauf urgence, et jamais la nuit", () => {
    expect(pick([action], { last: today })).toBeNull();
    expect(pick([urgent], { last: today })).not.toBeNull();
    expect(pick([urgent], { now: new Date(`${today}T21:30:00Z`) })).toBeNull();
    // 7 h 30 à Paris, puis 8 h.
    expect(pick([action], { now: new Date(`${today}T06:30:00Z`) })).toBeNull();
    expect(pick([action], { now: new Date(`${today}T07:00:00Z`) })).not.toBeNull();
  });
  it("respecte ce qui est coupé, déjà lu, trop vieux ou sans effet sur le plan", () => {
    expect(pick([action], { settings: { muted: ["gestes"] } })).toBeNull();
    expect(pick([signal("lu", { readAt: `${today}T07:00:00Z` })])).toBeNull();
    expect(pick([signal("vieux", { createdAt: "2027-03-06T06:00:00Z" })])).toBeNull();
    expect(pick([signal("inflation", { kind: "taux", data: { fact: "inflation" } })])).toBeNull();
  });
  it("lit des réglages abîmés sans se tromper d'heure", () => {
    expect(notificationSettings(null)).toEqual(DEFAULT_NOTIFICATIONS);
    expect(notificationSettings({ muted: ["taux", "constructor", 3], from: "25:00", to: "07:30", amounts: "oui" })).toEqual({ muted: ["taux"], from: "21:00", to: "07:30", amounts: false });
    expect(isQuiet({ ...DEFAULT_NOTIFICATIONS, from: "12:00", to: "14:00" }, "13:00")).toBe(true);
    expect(isQuiet({ ...DEFAULT_NOTIFICATIONS, from: "12:00", to: "12:00" }, "12:00")).toBe(false);
  });
  it("met en avant le geste le plus pressant pendant trois jours", () => {
    expect(pressing([info, action, urgent], today)?.key).toBe("urgent");
    expect(pressing([info, action], "2027-03-12")?.key).toBe("action");
    expect(pressing([info, action], "2027-03-13")).toBeNull();
    expect(pressing([{ ...urgent, readAt: "x" }], today)).toBeNull();
  });
});

describe("étape mise de côté", () => {
  const unknown = { ...profile, taxIncome: undefined };
  const lep = (day: string, until: string | null | undefined) => keys(state({ today: day, profile: unknown, events: [balance("c", "1000", day), balance("a", "1000", day)], choices: pathChoices({ aside: until === undefined ? {} : { lep: until } }) }));

  it("ne rappelle pas le LEP en janvier tant qu'il est de côté", () => {
    expect(lep("2027-01-02", undefined)).toContain("lep:2027");
    expect(lep("2027-01-02", null)).toEqual([]);
    expect(lep("2027-01-02", "2027-09-30")).toEqual([]);
  });

  it("annonce son retour, pendant deux semaines", () => {
    expect(lep("2027-09-29", "2027-09-30")).toEqual([]);
    expect(lep("2027-09-30", "2027-09-30")).toEqual(["reprise:lep:2027-09-30"]);
    expect(lep("2027-10-14", "2027-09-30")).toEqual(["reprise:lep:2027-09-30"]);
    expect(lep("2027-10-15", "2027-09-30")).toEqual([]);
    expect(renderSignal({ kind: "reprise", data: { step: "lep" } }, { amounts: false }).title).toBe("Une étape revient : LEP");
  });
});
