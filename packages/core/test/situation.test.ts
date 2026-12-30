import { describe, expect, it } from "vitest";
import { type Account, describeSituation, type LedgerEvent, parseEvent, type Profile } from "../src/index.ts";

let n = 0;
const ev = (type: string, date: string, accountId: string, payload: object): LedgerEvent =>
  parseEvent({
    id: `secret-evt-${++n}`,
    type,
    date,
    recordedAt: new Date(1.7e12 + n * 1000).toISOString(),
    deviceId: "secret-appareil",
    payload: { accountId, currency: "EUR", rate: "1", ...payload },
  });
const accounts: Account[] = [
  { id: "secret-1", name: "LCL Perso", envelope: "Compte courant", pocket: "reserve" },
  { id: "secret-2", name: "Revolut", envelope: "Compte courant", pocket: "reserve" },
  { id: "secret-3", name: "Mon livret", envelope: "Livret A", pocket: "reserve" },
  { id: "secret-4", name: "PEA Machin", envelope: "PEA", pocket: "long" },
];
const profile: Profile = { income: 2400, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 23_457, taxParts: 1 };
const events = [
  ev("balance", "2026-12-01", "secret-1", { amount: "3012.37" }),
  ev("balance", "2026-12-01", "secret-2", { amount: "204.99" }),
  ev("balance", "2026-12-01", "secret-3", { amount: "2000" }),
  ev("deposit", "2026-12-02", "secret-4", { amount: "300" }),
  ev("buy", "2026-12-03", "secret-4", { asset: { id: "LU1681043599", name: "Amundi Monde" }, quantity: "2", price: "100", fees: "1" }),
];
const text = describeSituation(accounts, events, profile, "2026-12-26");

describe("ce qui part chez Claude", () => {
  it("regroupe par type de compte et arrondit à la dizaine", () => {
    expect(text).toMatch(/- Compte courant : 3\s220 €/);
    expect(text).not.toMatch(/3012|204[,.]99|3217/);
  });
  it("ne contient ni nom, ni identifiant, ni titre, ni revenu fiscal", () => {
    for (const word of ["LCL", "Revolut", "Mon livret", "Machin", "secret", "Amundi", "LU1681043599", "23457", "23 457", "23\u202f457", "fiscal"]) expect(text).not.toContain(word);
  });
  it("range les devises à part, sans les compter dans la sécurité", () => {
    const abroad: Account = { id: "secret-5", name: "Istanbul", envelope: "Compte courant", pocket: "reserve", currency: "TRY" };
    const more = describeSituation([...accounts, abroad], [...events, ev("balance", "2026-12-01", "secret-5", { currency: "TRY", rate: "0.02", amount: "50000" })], profile, "2026-12-26");
    expect(more).toMatch(/- Comptes en devises, convertis en euros : 1.000 €/);
    expect(more).not.toMatch(/TRY|Istanbul/);
    const covered = (s: string) => s.split("\n").filter((l) => /couvertes|dort/.test(l));
    expect(covered(more)).toEqual(covered(text));
  });
  it("reprend le plan calculé par MTM", () => {
    expect(text).toContain("Horizon des placements : plus de 8 ans.");
    expect(text).toContain("Étapes du plan");
    expect(text).toContain("Dépenses couvertes");
  });
  it("dit ce qui manque au lieu de l'inventer", () => {
    const empty = describeSituation([], [], null, "2026-12-26");
    expect(empty).toContain("Aucun compte suivi");
    expect(empty).toContain("Situation non renseignée");
    expect(empty).not.toContain("€");
  });
  it("n'écrit jamais de zéro négatif", () => {
    const r = describeSituation(accounts.slice(0, 1), [ev("balance", "2026-12-01", "secret-1", { amount: "-3" })], null, "2026-12-26");
    expect(r).toContain("Compte courant : 0 €");
  });
});
