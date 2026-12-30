import { Decimal } from "decimal.js";

/** Devises dont la Banque centrale européenne publie le cours chaque jour ouvré. */
const PUBLISHED = "USD JPY CZK DKK GBP HUF PLN RON SEK CHF ISK NOK TRY AUD BRL CAD CNY HKD IDR ILS INR KRW MXN MYR NZD PHP SGD THB ZAR".split(" ");
/** Devises à parité fixe avec une devise publiée. Dirham des Émirats : 3,6725 pour un dollar depuis 1997, d'après sa banque centrale. */
const PEGS: Record<string, { to: string; rate: string }> = { AED: { to: "USD", rate: "3.6725" } };

/** Un compte dans une autre devise ne peut pas être compté : MTM n'invente pas de cours. */
export const canConvert = (currency: string) => PUBLISHED.includes(currency) || Object.hasOwn(PEGS, currency);

/** Cours de référence d'un jour : combien d'unités de chaque devise pour un euro. */
export interface Exchange {
  day: string;
  perEuro: Record<string, string>;
}

/** Lit le fichier quotidien de la BCE. Null s'il n'a pas la forme attendue. */
export function parseExchange(xml: string): Exchange | null {
  const day = /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const perEuro = Object.fromEntries(
    [...xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]/g)].filter((m) => Number(m[2]) > 0).map((m) => [m[1]!, m[2]!]),
  );
  return day && Object.keys(perEuro).length > 0 ? { day, perEuro } : null;
}

/** Valeur en euros d'une unité de la devise, ou null si le cours manque. */
export function euroRate({ perEuro }: Exchange, currency: string): string | null {
  const peg = PEGS[currency];
  const base = perEuro[peg?.to ?? currency];
  if (!base) return null;
  return new Decimal(1).div(new Decimal(base).times(peg?.rate ?? 1)).toDecimalPlaces(12).toFixed();
}
