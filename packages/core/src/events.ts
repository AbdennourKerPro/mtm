import { Decimal } from "decimal.js";

export const OPERATIONS = ["deposit", "withdrawal", "buy", "sell", "dividend", "fee", "tax", "split", "balance"] as const;
export type OperationType = (typeof OPERATIONS)[number];

export interface Asset {
  /** ISIN de préférence, sinon symbole. En majuscules : c'est l'identité du titre. */
  id: string;
  name: string;
}

/** Montants et quantités sont des chaînes décimales ("12.34"), jamais des nombres flottants. */
interface Common {
  accountId: string;
  currency: string;
  /** Valeur en euros d'une unité de la devise, le jour de l'opération. "1" pour l'euro. */
  rate: string;
  note?: string;
}
export interface CashPayload extends Common {
  amount: string;
  asset?: Asset;
}
export interface TradePayload extends Common {
  asset: Asset;
  quantity: string;
  price: string;
  fees: string;
}
export interface SplitPayload {
  accountId: string;
  asset: Asset;
  /** Nombre de titres après l'opération pour un titre avant. */
  ratio: string;
  note?: string;
}
/** Solde constaté à une date, sur un livret ou un compte courant dont on ne suit pas chaque mouvement. */
export interface BalancePayload extends Common {
  /** Négatif pour un découvert. */
  amount: string;
  asset?: undefined;
}
export interface VoidPayload {
  targetId: string;
}

interface Base {
  id: string;
  /** Date de l'opération, AAAA-MM-JJ. */
  date: string;
  /** Date d'enregistrement, ISO 8601 en UTC. */
  recordedAt: string;
  deviceId: string;
}
export type CashType = "deposit" | "withdrawal" | "dividend" | "fee" | "tax";
export type LedgerEvent = Base &
  (
    | { type: CashType; payload: CashPayload }
    | { type: "buy"; payload: TradePayload }
    | { type: "sell"; payload: TradePayload }
    | { type: "split"; payload: SplitPayload }
    | { type: "balance"; payload: BalancePayload }
    | { type: "void"; payload: VoidPayload }
  );

export class InvalidEvent extends Error {}

const fail = (message: string): never => {
  throw new InvalidEvent(message);
};
const record = (v: unknown, name: string) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(`${name} manquant`);
const text = (v: unknown, name: string, max = 200) =>
  typeof v === "string" && v.trim() && v.length <= max ? v.trim() : fail(`${name} manquant ou trop long`);

function decimal(v: unknown, name: string, min: "positive" | "zero" | "any") {
  if (typeof v !== "string" || !(min === "any" ? /^-?\d{1,15}(\.\d{1,12})?$/ : /^\d{1,15}(\.\d{1,12})?$/).test(v)) return fail(`${name} : nombre attendu`);
  if (min === "positive" && new Decimal(v).isZero()) return fail(`${name} : doit être supérieur à zéro`);
  return v;
}

export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) && v >= "1950-01-01";
}

function asset(v: unknown): Asset {
  const a = record(v, "Titre");
  return { id: text(a.id, "Code du titre", 40).toUpperCase(), name: text(a.name, "Nom du titre") };
}

/** Vérifie et nettoie un événement. Même règle à la saisie, à l'import et sur le serveur. */
export function parseEvent(input: unknown): LedgerEvent {
  const e = record(input, "Événement");
  const recordedAt = text(e.recordedAt, "Date d'enregistrement", 40);
  if (Number.isNaN(Date.parse(recordedAt))) fail("Date d'enregistrement invalide");
  const base: Base = {
    id: text(e.id, "Identifiant", 100),
    date: isDate(e.date) ? e.date : fail("Date invalide"),
    recordedAt: new Date(recordedAt).toISOString(),
    deviceId: text(e.deviceId, "Appareil", 100),
  };
  const p = record(e.payload, "Contenu");
  if (e.type === "void") return { ...base, type: "void", payload: { targetId: text(p.targetId, "Opération annulée", 100) } };

  const accountId = text(p.accountId, "Compte", 100);
  const note = p.note === undefined || p.note === "" ? {} : { note: text(p.note, "Note", 1000) };
  if (e.type === "split")
    return { ...base, type: "split", payload: { accountId, asset: asset(p.asset), ratio: decimal(p.ratio, "Ratio", "positive"), ...note } };

  const currency = typeof p.currency === "string" && /^[A-Z]{3}$/.test(p.currency) ? p.currency : fail("Devise invalide");
  const rate = decimal(p.rate, "Taux de change", "positive");
  if (currency === "EUR" && !new Decimal(rate).eq(1)) fail("Le taux de l'euro est 1");
  const common = { accountId, currency, rate, ...note };
  switch (e.type) {
    case "buy":
    case "sell":
      return {
        ...base,
        type: e.type,
        payload: {
          ...common,
          asset: asset(p.asset),
          quantity: decimal(p.quantity, "Quantité", "positive"),
          price: decimal(p.price, "Prix", "zero"),
          fees: decimal(p.fees, "Frais", "zero"),
        },
      };
    case "balance":
      return { ...base, type: "balance", payload: { ...common, amount: decimal(p.amount, "Solde", "any") } };
    case "deposit":
    case "withdrawal":
    case "dividend":
    case "fee":
    case "tax":
      return {
        ...base,
        type: e.type,
        payload: {
          ...common,
          amount: decimal(p.amount, "Montant", "positive"),
          ...(p.asset === undefined ? {} : { asset: asset(p.asset) }),
        },
      };
    default:
      return fail("Type d'opération inconnu");
  }
}

/** Retire les annulations et les opérations annulées, puis trie dans l'ordre chronologique. */
export function activeOperations(events: Iterable<LedgerEvent>) {
  const all = [...events];
  const voided = new Set(all.flatMap((e) => (e.type === "void" ? [e.payload.targetId] : [])));
  return all
    .filter((e) => e.type !== "void")
    .filter((e) => !voided.has(e.id))
    .sort((a, b) => compare(a.date, b.date) || compare(a.recordedAt, b.recordedAt) || compare(a.id, b.id));
}
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
