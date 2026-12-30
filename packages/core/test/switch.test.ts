import { describe, expect, it } from "vitest";
import { type Account, type BankConnection, bankSwitch, canConvert, computePortfolio, euroRate, parseEvent, type FlowView, parseExchange, switchMoves, switchSteps } from "../src/index.ts";

describe("cours des devises", () => {
  const xml = `<Cube><Cube time='2026-12-30'><Cube currency='USD' rate='1.25'/><Cube currency='TRY' rate='50'/></Cube></Cube>`;
  it("lit le fichier de la BCE et refuse le reste", () => {
    expect(parseExchange(xml)).toEqual({ day: "2026-12-30", perEuro: { USD: "1.25", TRY: "50" } });
    expect(parseExchange("<html>maintenance</html>")).toBeNull();
  });
  it("convertit, ou dit qu'il ne sait pas", () => {
    const rates = parseExchange(xml)!;
    expect([euroRate(rates, "TRY"), euroRate(rates, "AED"), euroRate(rates, "GBP")]).toEqual(["0.02", "0.217835262083", null]);
    expect([canConvert("TRY"), canConvert("AED"), canConvert("MAD"), canConvert("constructor")]).toEqual([true, true, false, false]);
  });
});

describe("changement de banque", () => {
  const account = (id: string, envelope: Account["envelope"]): Account => ({ id, name: id, envelope, pocket: "reserve" });
  const link = (bank: string, ...accounts: string[]): BankConnection => ({ id: bank, bank, accounts, validUntil: "2027-06-24T10:00:00Z", fetchedAt: null, error: null, skipped: [], moves: false, movesAt: null });
  const cash = (amounts: Record<string, string>) =>
    computePortfolio(
      Object.entries(amounts).map(([accountId, amount]) =>
        parseEvent({ id: accountId, type: "balance", date: "2027-01-10", recordedAt: "2027-01-10T08:00:00Z", deviceId: "banque", payload: { accountId, currency: "EUR", rate: "1", amount } }),
      ),
    );
  const change = { from: "Ancienne", to: "Nouvelle", accounts: ["vieux"], done: [] };
  const accounts = [account("vieux", "Compte courant"), account("livret", "Livret A"), account("neuf", "Compte courant")];
  const done = (...args: Parameters<typeof switchSteps>) => switchSteps(...args).filter((s) => s.done).map((s) => s.id);

  it("constate la connexion et le compte vidé, le reste se coche", () => {
    expect(done(change, [link("Ancienne", "vieux")], accounts, cash({ vieux: "12.50" }))).toEqual([]);
    const both = [link("Ancienne", "vieux"), link("Nouvelle", "neuf")];
    expect(done(change, both, accounts, cash({ vieux: "0.00", neuf: "3" }))).toEqual(["connecter", "vider"]);
    expect(done({ ...change, done: ["mouvements", "epargne"] }, both, accounts, cash({ vieux: "-4" }))).toEqual(["connecter", "mouvements", "epargne"]);
    // Un solde jamais lu n'est pas un compte vide.
    expect(done(change, both, accounts, cash({}))).toEqual(["connecter"]);
  });
  it("dit ce qui se paie encore dans l'ancienne banque, et où arrive la paie", () => {
    const regular = (key: string, on: string) => ({ key, name: key, account: on, amount: 10, first: "2026-10-05", last: "2026-12-05", next: "2027-01-05", count: 3 });
    const flows = { regulars: [regular("EDF", "vieux"), regular("LOYER", "vieux")], pay: regular("PAIE", "neuf"), moves: [{ account: "neuf", key: "LOYER" }] } as unknown as FlowView;
    const both = [link("Ancienne", "vieux"), link("Nouvelle", "neuf")];
    const { left, payArrived } = switchMoves(change, both, flows);
    expect([left.map((r) => r.key), payArrived]).toEqual([["EDF"], true]);
    expect(switchMoves(change, both.slice(0, 1), flows)).toMatchObject({ left: [{}, {}], payArrived: false });
  });
  it("ne parle des livrets que s'il en reste ailleurs que dans la nouvelle banque", () => {
    const ids = (connection: BankConnection, list = accounts) => switchSteps(change, [connection], list, cash({})).map((s) => s.id);
    expect(ids(link("Nouvelle", "neuf"))).toContain("epargne");
    expect(ids(link("Nouvelle", "neuf", "livret"))).not.toContain("epargne");
    expect(ids(link("Nouvelle"), accounts.slice(0, 1))).not.toContain("epargne");
  });
  it("ignore un réglage vide ou abîmé", () => {
    expect([bankSwitch(null), bankSwitch({ from: "A" })]).toEqual([null, null]);
    expect(bankSwitch({ from: "A", to: "B", accounts: ["x", 3], done: ["mouvements", "autre"] })).toEqual({ from: "A", to: "B", accounts: ["x"], done: ["mouvements"] });
  });
});
