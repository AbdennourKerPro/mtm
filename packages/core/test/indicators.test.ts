import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";
import { idleCash, type LedgerEvent, parseEvent, wealthChange, wealthHistory } from "../src/index.ts";

let n = 0;
const ev = (type: string, date: string, accountId: string, payload: object): LedgerEvent =>
  parseEvent({
    id: `e${++n}`,
    type,
    date,
    recordedAt: new Date(1.7e12 + n * 1000).toISOString(),
    deviceId: "d",
    payload: { accountId, currency: "EUR", rate: "1", ...payload },
  });
const balance = (date: string, account: string, amount: string) => ev("balance", date, account, { amount });
const totals = (events: LedgerEvent[], ids: string[]) => wealthHistory(events, ids).map((d) => [d.date, d.total.toFixed()]);
const change = (events: LedgerEvent[], ids: string[], from: string) => {
  const c = wealthChange(wealthHistory(events, ids), from);
  return c && [c.since, c.amount.toFixed()];
};

describe("évolution du patrimoine", () => {
  it("garde le dernier solde connu de chaque compte", () => {
    const events = [balance("2026-12-01", "lcl", "1000"), balance("2026-12-03", "revolut", "200.50"), balance("2026-12-05", "lcl", "900")];
    expect(totals(events, ["lcl", "revolut"])).toEqual([["2026-12-01", "1000"], ["2026-12-03", "1200.5"], ["2026-12-05", "1100.5"]]);
  });

  it("ne garde que la fin de journée et ignore les comptes non suivis", () => {
    const events = [balance("2026-12-01", "lcl", "1000"), balance("2026-12-01", "lcl", "800"), balance("2026-12-02", "fermé", "5000")];
    expect(totals(events, ["lcl"])).toEqual([["2026-12-01", "800"]]);
  });

  it("ne compte pas un compte ajouté comme un gain", () => {
    const events = [balance("2026-12-01", "lcl", "1000"), balance("2026-12-10", "livret", "5000"), balance("2026-12-20", "livret", "5100")];
    expect(change(events, ["lcl", "livret"], "2026-12-05")).toEqual(["2026-12-05", "100"]);
    expect(wealthHistory(events, ["lcl", "livret"])[1]).toMatchObject({ added: ["livret"] });
  });

  it("laisse neutre un virement du compte courant vers un PEA neuf, puis l'achat hors frais", () => {
    const asset = { id: "LU1681043599", name: "Monde" };
    const events = [
      balance("2026-12-01", "lcl", "1000"),
      balance("2026-12-10", "lcl", "700"),
      ev("deposit", "2026-12-10", "pea", { amount: "300" }),
      ev("buy", "2026-12-11", "pea", { asset, quantity: "2", price: "100", fees: "0" }),
    ];
    expect(change(events, ["lcl", "pea"], "2026-12-01")).toEqual(["2026-12-01", "0"]);
  });

  it("part du début du suivi quand la période demandée est plus longue", () => {
    const events = [balance("2026-12-01", "lcl", "1000"), balance("2026-12-09", "lcl", "940")];
    expect(change(events, ["lcl"], "2025-12-09")).toEqual(["2026-12-01", "-60"]);
    expect(change([], ["lcl"], "2025-12-09")).toBeNull();
  });
});

describe("argent qui dort", () => {
  const idle = (current: number, livretA: number, expenses: number) => {
    const r = idleCash(new Decimal(current), new Decimal(livretA), expenses);
    return [r.idle.toFixed(), r.yearlyInterest.toFixed()];
  };
  it("laisse un mois de dépenses et applique le taux du Livret A", () => expect(idle(3500, 0, 1500)).toEqual(["2000", "34"]));
  it("ne dit rien sous un mois de dépenses ou à découvert", () => {
    expect(idle(1200, 0, 1500)).toEqual(["0", "0"]);
    expect(idle(-50, 0, 0)).toEqual(["0", "0"]);
  });
  it("s'arrête au plafond du Livret A", () => expect(idle(11_500, 21_950, 1500)).toEqual(["10000", "17"]));
});
