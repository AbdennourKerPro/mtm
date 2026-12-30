import type { Account, LedgerEvent, OperationType, Pocket } from "@mtm/core";
import type { Decimal } from "decimal.js";

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const signed = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", signDisplay: "exceptZero" });
const whole = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const units = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 8 });
const longDay = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

// L'arrondi n'a lieu qu'ici, à l'affichage.
export const money = (v: Decimal) => euros.format(v.toDecimalPlaces(2).toNumber());
/** Un cours de Bourse, avec ses centimes. */
export const price = (v: number) => euros.format(v);
export const gain = (v: Decimal) => signed.format(v.toDecimalPlaces(2).toNumber());
/** Ordres de grandeur du plan, sans centimes. */
export const round = (v: number) => whole.format(v);
const signedWhole = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "exceptZero" });
export const roundGain = (v: number) => signedWhole.format(v);
/** Graduations d'un axe : « 12 k€ » au-delà de dix mille. */
export const compact = (v: number) => (Math.abs(v) < 10_000 ? whole.format(v) : `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k€`);
export const percent = (v: number) => `${v.toLocaleString("fr-FR")} %`;
const signedShare = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
export const share = (v: Decimal) => signedShare.format(v.toDecimalPlaces(4).toNumber());
export const quantity = (v: Decimal) => units.format(v.toNumber());
export const amountIn = (v: Decimal, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(v.toDecimalPlaces(2).toNumber());
const currencies = new Intl.DisplayNames("fr-FR", { type: "currency" });
/** « livre turque » plutôt que « TRY ». */
export const currencyName = (code: string) => currencies.of(code) ?? code;
export const day = (date: string) => longDay.format(new Date(date)).replace(/^1 /, "1er ");
const short = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
export const shortDay = (date: string) => short.format(new Date(date));
export const monthOf = (date: string) => month.format(new Date(date));

export const POCKETS: Record<Pocket, string> = { reserve: "Disponible tout de suite", long: "Placé pour longtemps", court: "Court terme" };
export const OPERATION_NAMES: Record<OperationType, string> = {
  buy: "Achat",
  sell: "Vente",
  dividend: "Dividende",
  deposit: "Versement",
  withdrawal: "Retrait",
  fee: "Frais",
  tax: "Impôt",
  split: "Division de titre",
  balance: "Solde",
};
export const operationName = (e: LedgerEvent) => (e.type === "void" ? "Annulation" : OPERATION_NAMES[e.type]);
export const accountName = (accounts: Account[], id: string) => accounts.find((a) => a.id === id)?.name ?? "Compte inconnu";

/** Un deux-points ne passe jamais seul à la ligne. */
export const glued = (text: string) => text.replace(/ ([:;?!])/g, "\u00a0$1");
