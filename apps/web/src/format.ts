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
export const gain = (v: Decimal) => signed.format(v.toDecimalPlaces(2).toNumber());
/** Ordres de grandeur du plan, sans centimes. */
export const round = (v: number) => whole.format(v);
export const quantity = (v: Decimal) => units.format(v.toNumber());
export const amountIn = (v: Decimal, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(v.toDecimalPlaces(2).toNumber());
export const day = (date: string) => longDay.format(new Date(date));
export const monthOf = (date: string) => month.format(new Date(date));

export const POCKETS: Record<Pocket, string> = { reserve: "Réserve", long: "Long terme", court: "Court terme" };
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
