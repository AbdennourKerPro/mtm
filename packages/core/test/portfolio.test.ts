import { describe, expect, it } from "vitest";
import { computePortfolio, InvalidEvent, type LedgerEvent, parseEvent, sumTotals } from "../src/index.ts";

let n = 0;
const ev = (type: string, date: string, payload: object, id = `e${++n}`): LedgerEvent =>
  parseEvent({
    id,
    type,
    date,
    recordedAt: new Date(1.7e12 + n * 1000).toISOString(),
    deviceId: "d",
    payload: type === "void" ? payload : { accountId: "pea", ...(type === "split" ? {} : { currency: "EUR", rate: "1" }), ...payload },
  });
const cw8 = { id: "LU1681043599", name: "Amundi MSCI World" };
const trade = (quantity: string, price: string, fees = "0", more = {}) => ({ asset: cw8, quantity, price, fees, ...more });
const only = (events: LedgerEvent[]) => {
  const p = computePortfolio(events);
  return { ...p, position: p.positions[0], totals: p.accounts.get("pea")! };
};

describe("prix de revient et liquidités", () => {
  it("suit un cas complet calculé à la main", () => {
    // 10 × 100 + 5 = 1005 ; 10 × 120 + 5 = 1205 ; total 2210 pour 20 titres, soit 110,50.
    // Vente de 5 à 130, frais 5 : 645 - 5 × 110,50 = 92,50 de plus-value. Reste 15 × 110,50 = 1657,50.
    const { position, totals, issues } = only([
      ev("deposit", "2026-01-01", { amount: "3000" }),
      ev("buy", "2026-01-02", trade("10", "100", "5")),
      ev("buy", "2026-02-02", trade("10", "120", "5")),
      ev("sell", "2026-03-02", trade("5", "130", "5")),
      ev("dividend", "2026-04-02", { amount: "12.30", asset: cw8 }),
      ev("fee", "2026-05-02", { amount: "2" }),
      ev("tax", "2026-05-03", { amount: "1.50" }),
      ev("withdrawal", "2026-06-02", { amount: "100" }),
    ]);
    expect(issues).toEqual([]);
    expect(position!.quantity.toFixed()).toBe("15");
    expect(position!.unitCost.toFixed()).toBe("110.5");
    expect(position!.cost.toFixed()).toBe("1657.5");
    expect(totals.realized.toFixed()).toBe("92.5");
    // 3000 - 1005 - 1205 + 645 + 12,30 - 2 - 1,50 - 100
    expect(totals.cash.toFixed()).toBe("1343.8");
    expect(totals.contributed.toFixed()).toBe("2900");
    expect(totals.fees.toFixed()).toBe("17");
    expect(totals.dividends.toFixed()).toBe("12.3");
    expect(totals.taxes.toFixed()).toBe("1.5");
  });

  it("vérifie l'égalité comptable, même avec des tiers", () => {
    const { totals } = only([
      ev("deposit", "2026-01-01", { amount: "1000" }),
      ev("buy", "2026-01-02", trade("3", "33.33", "0.01")),
      ev("buy", "2026-01-03", trade("4", "10.07")),
      ev("sell", "2026-01-04", trade("2", "40")),
      ev("sell", "2026-01-05", trade("5", "41")),
    ]);
    expect(totals.cost.toFixed()).toBe("0");
    expect(totals.cash.toFixed(8)).toBe(totals.contributed.plus(totals.realized).toFixed(8));
  });

  it("additionne les décimales exactement", () => {
    const { totals } = only([ev("deposit", "2026-01-01", { amount: "0.1" }), ev("deposit", "2026-01-01", { amount: "0.2" })]);
    expect(totals.cash.toFixed()).toBe("0.3");
  });

  it("convertit en euros au taux de l'opération", () => {
    const { position, totals } = only([ev("buy", "2026-01-02", trade("2", "50", "1", { currency: "USD", rate: "0.9" }))]);
    expect(position!.cost.toFixed()).toBe("90.9");
    expect(totals.fees.toFixed()).toBe("0.9");
  });

  it("garde le prix de revient total après une division", () => {
    const { position } = only([ev("buy", "2026-01-02", trade("2", "50")), ev("split", "2026-02-02", { asset: cw8, ratio: "5" })]);
    expect(position!.quantity.toFixed()).toBe("10");
    expect(position!.unitCost.toFixed()).toBe("10");
  });

  it("repart de zéro après une vente totale", () => {
    const { position } = only([
      ev("buy", "2026-01-02", trade("2", "50")),
      ev("sell", "2026-01-03", trade("2", "80")),
      ev("buy", "2026-01-04", trade("1", "70")),
    ]);
    expect(position!.unitCost.toFixed()).toBe("70");
  });

  it("ignore les opérations annulées et l'ordre de saisie", () => {
    const wrong = ev("buy", "2026-01-02", trade("99", "50"));
    const events = [ev("sell", "2026-03-01", trade("1", "60")), wrong, ev("buy", "2026-01-02", trade("2", "50")), ev("void", "2026-03-02", { targetId: wrong.id })];
    const a = only(events);
    const b = only([...events].reverse());
    expect(a.position!.quantity.toFixed()).toBe("1");
    expect(a.issues).toEqual([]);
    expect(b).toEqual(a);
  });

  it("signale une vente à découvert sans fausser le portefeuille", () => {
    const sale = ev("sell", "2026-01-03", trade("3", "80"));
    const { position, totals, issues } = only([ev("buy", "2026-01-02", trade("2", "50")), sale]);
    expect(issues).toEqual([{ eventId: sale.id, message: expect.stringContaining("Vente supérieure") }]);
    expect(position!.quantity.toFixed()).toBe("2");
    expect(totals.cash.toFixed()).toBe("-100");
  });

  it("sépare les comptes", () => {
    const p = computePortfolio([
      ev("buy", "2026-01-02", trade("2", "50")),
      ev("buy", "2026-01-02", trade("1", "70", "0", { accountId: "cto" })),
    ]);
    expect(p.positions).toHaveLength(2);
    expect(sumTotals(p.accounts.values()).cost.toFixed()).toBe("170");
  });
});

describe("contrôle des événements", () => {
  it.each([
    ["date impossible", "buy", "2026-02-30", trade("1", "1")],
    ["quantité nulle", "buy", "2026-01-01", trade("0", "1")],
    ["montant négatif", "deposit", "2026-01-01", { amount: "-5" }],
    ["notation scientifique", "deposit", "2026-01-01", { amount: "1e5" }],
    ["taux de l'euro différent de 1", "deposit", "2026-01-01", { amount: "5", rate: "2" }],
    ["type inconnu", "cadeau", "2026-01-01", { amount: "5" }],
  ])("refuse : %s", (_, type, date, payload) => {
    expect(() => ev(type, date, payload)).toThrow(InvalidEvent);
  });
});

describe("solde constaté", () => {
  it("remplace les liquidités sans compter comme un versement", () => {
    const { totals, balances } = only([
      ev("balance", "2026-01-01", { amount: "500" }),
      ev("deposit", "2026-01-15", { amount: "50" }),
      ev("balance", "2026-02-01", { amount: "-12.34" }),
    ]);
    expect(totals.cash.toFixed()).toBe("-12.34");
    expect(totals.contributed.toFixed()).toBe("50");
    expect(balances.get("pea")).toMatchObject({ date: "2026-02-01", currency: "EUR" });
  });
});
