import { describe, expect, it } from "vitest";
import { findAmounts } from "../src/index.ts";

const found = (text: string) => findAmounts(text).map(([a, b]) => text.slice(a, b).replace(/\s/g, " "));
const shown = (v: number, currency: string) => new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(v);

describe("montants dans un texte", () => {
  it("trouve ceux que l'application écrit, dans toutes les devises", () => {
    for (const currency of ["EUR", "USD", "GBP", "JPY", "TRY", "AED", "CHF"])
      for (const v of [0, 7.5, -905.59, 1234567.89]) {
        const text = shown(v, currency);
        expect(findAmounts(text), text).toEqual([[0, text.length]]);
      }
  });
  it("les trouve au milieu d'une phrase, fourchettes comprises", () => {
    expect(found("Mets 4 500 € de côté, puis 20€.")).toEqual(["4 500 €", "20€"]);
    expect(found("Entre 200 et 300 €, soit +83,32 € ou 12,5 k€")).toEqual(["200 et 300 €", "+83,32 €", "12,5 k€"]);
    expect(found("environ 2 300 euros par mois")).toEqual(["2 300 euros"]);
  });
  it("laisse les dates, les taux et les quantités", () => {
    expect(found("Le 30 décembre 2026, 3 ETF à 1,7 %, étape 1 sur 3, dans 5 ans")).toEqual([]);
    expect(found("Livret A à 1,7 % depuis 2026. Il reste 40 €")).toEqual(["40 €"]);
  });
});
