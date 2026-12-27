import { expect, it } from "vitest";
import { isIsin, REFERENCE, SECURITIES, securityOf, yearlyFees } from "../src/index.ts";

it("a des codes uniques et des ISIN valides", () => {
  expect(SECURITIES).toHaveLength(45);
  expect(new Set(SECURITIES.map((s) => s.id)).size).toBe(45);
  expect(SECURITIES.filter((s) => !isIsin(s.isin))).toEqual([]);
  expect(securityOf(REFERENCE)?.kind).toBe("fonds");
});
it("reconnaît un ISIN mal recopié", () => {
  expect(["FR0000120073", "IE0002XZSHO1"].every(isIsin)).toBe(true);
  expect(["FR0000120074", "FR0000210073", "FR000012007", "", null].some(isIsin)).toBe(false);
});
it("additionne douze achats et les frais fixes", () => {
  expect(yearlyFees({ perOrder: 2.5, perMonth: 7.5 })).toBe(120);
  expect(yearlyFees({ perOrder: 0.99, perMonth: 0 })).toBe(11.88);
});
