import { expect, it } from "vitest";
import { REFERENCE, SECURITIES, securityOf } from "../src/index.ts";

const luhn = (isin: string) =>
  [...isin].map((c) => Number.parseInt(c, 36)).join("").split("").reverse().reduce((sum, d, i) => sum + [...String(Number(d) * (i % 2 ? 2 : 1))].reduce((a, b) => a + Number(b), 0), 0) % 10 === 0;

it("a des codes uniques et des ISIN valides", () => {
  expect(SECURITIES).toHaveLength(45);
  expect(new Set(SECURITIES.map((s) => s.id)).size).toBe(45);
  expect(SECURITIES.filter((s) => !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s.isin) || !luhn(s.isin))).toEqual([]);
  expect(securityOf(REFERENCE)?.kind).toBe("fonds");
});
