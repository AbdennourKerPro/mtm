import { Decimal } from "decimal.js";
import { InvalidEvent, isDate, type LedgerEvent, type OperationType, parseEvent } from "./events.ts";

const SEPARATORS = [";", "\t", ","] as const;
/** Certaines banques écrivent un titre et le nom du compte au-dessus des colonnes. */
const PREAMBLE = 15;
/** Une ligne d'en-tête nomme une date et au moins un chiffre, sans contenir de date elle-même. */
function isHeader(cells: string[]) {
  const m = guessMapping(cells);
  return m.date !== undefined && (m.amount ?? m.quantity ?? m.price) !== undefined && !cells.some((c) => parseDate(c));
}
/** Position de l'en-tête parmi les lignes lues. */
export const headerIndex = (rows: string[][]) => Math.max(0, rows.slice(0, PREAMBLE).findIndex(isHeader));

/** Lit un CSV (guillemets, séparateur « ; », « , » ou tabulation détecté sur l'en-tête). */
export function parseCsv(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/, PREAMBLE);
  const head = lines[0]!.replace(/"[^"]*"/g, "");
  const separator =
    lines.flatMap((l) => SEPARATORS.filter((s) => isHeader(l.split(s).map((c) => c.replace(/"/g, "").trim()))))[0] ??
    SEPARATORS.reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (c === separator) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

/** "1 234,56 €", "1.234,56" ou "1,234.56" → "1234.56". Le signe est conservé. */
export function parseAmount(raw: string): string | null {
  let s = raw.replace(/[\s\u00a0\u202f'’]|€|\$|£|[A-Z]{3}$/g, "").replace(/^\+/, "").replace("−", "-");
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replaceAll(".", "").replace(",", ".") : s.replaceAll(",", "");
  else if (comma >= 0) s = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return new Decimal(s).toFixed();
}

/** Accepte AAAA-MM-JJ et JJ/MM/AAAA (ou JJ-MM-AAAA, JJ.MM.AAAA), avec ou sans heure. */
export function parseDate(raw: string): string | null {
  const iso = /^(\d{4})[-/](\d{2})[-/](\d{2})(?!\d)/.exec(raw);
  const fr = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/.exec(raw);
  const date = iso
    ? `${iso[1]}-${iso[2]}-${iso[3]}`
    : fr
      ? `${fr[3]}-${fr[2]!.padStart(2, "0")}-${fr[1]!.padStart(2, "0")}`
      : null;
  return isDate(date) ? date : null;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const TYPE_WORDS: [OperationType, RegExp][] = [
  ["split", /\b(split|division)\b/],
  ["dividend", /\b(dividendes?|dividends?|coupons?|distribution)\b/],
  ["tax", /\b(taxes?|tax|impots?|prelevements?|ttf)\b/],
  ["fee", /\b(frais|fees?|commissions?|droits de garde)\b/],
  ["buy", /\b(achats?|buy|bought|souscriptions?)\b/],
  ["sell", /\b(ventes?|sell|sold|rachats?)\b/],
  ["withdrawal", /\b(retraits?|withdrawal|virement sortant|virement emis)\b/],
  ["deposit", /\b(versements?|depots?|deposit|virement|alimentation|apport)\b/],
];
export function guessType(raw: string): OperationType | null {
  const s = plain(raw);
  return TYPE_WORDS.find(([, re]) => re.test(s))?.[0] ?? null;
}

export const FIELDS = ["date", "type", "assetId", "assetName", "quantity", "price", "amount", "fees", "currency", "rate"] as const;
export type Field = (typeof FIELDS)[number];
/** Colonne choisie pour chaque champ. */
export type Mapping = Partial<Record<Field, number>>;

const HEADER_WORDS: Record<Field, RegExp> = {
  date: /^date/,
  type: /^(type|operation|sens|nature|action|transaction type)/,
  assetId: /(isin|symbole?|ticker|code)/,
  assetName: /^(nom|libelle|valeur|titre|instrument|name|security|produit|product)/,
  quantity: /(quantite|qte|quantity|shares|nombre)/,
  price: /(cours|prix|price)/,
  amount: /(montant|total|amount|net)/,
  fees: /(frais|commission|courtage|fee)/,
  currency: /(devise|currency)/,
  rate: /(taux|change|fx|rate)/,
};
export function guessMapping(header: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of FIELDS) {
    const i = header.findIndex((h, n) => !used.has(n) && HEADER_WORDS[field].test(plain(h)));
    if (i >= 0) {
      mapping[field] = i;
      used.add(i);
    }
  }
  return mapping;
}

export type ImportRow = { line: number } & ({ event: LedgerEvent } | { error: string });

async function digest(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Transforme les lignes d'un relevé en opérations. L'identifiant dépend du contenu de la ligne :
 * importer deux fois le même relevé, même depuis deux appareils, ne crée aucun doublon.
 */
export async function importRows(
  rows: string[][],
  mapping: Mapping,
  context: { accountId: string; deviceId: string; recordedAt: string; /** Lignes au-dessus de l'en-tête. */ skipped?: number },
): Promise<ImportRow[]> {
  const seen = new Map<string, number>();
  const start = Date.parse(context.recordedAt);
  // Beaucoup de courtiers listent du plus récent au plus ancien : on rétablit l'ordre du même jour.
  const dates = rows.map((r) => parseDate(r[mapping.date ?? -1] ?? "")).filter((d) => d !== null);
  const descending = dates.length > 1 && dates[0]! > dates.at(-1)!;

  return Promise.all(
    rows.map(async (row, index): Promise<ImportRow> => {
      const line = index + 2 + (context.skipped ?? 0);
      const cell = (f: Field) => (mapping[f] === undefined ? "" : (row[mapping[f]] ?? ""));
      const content = JSON.stringify([context.accountId, row]);
      const occurrence = (seen.get(content) ?? 0) + 1;
      seen.set(content, occurrence);
      const number = (f: Field, label: string, fallback?: string) => {
        if (!cell(f) && fallback !== undefined) return fallback;
        const n = parseAmount(cell(f));
        if (n === null) throw new InvalidEvent(`${label} illisible${cell(f) ? ` : « ${cell(f)} »` : ""}`);
        return n.replace(/^-/, "");
      };
      /** Le montant net d'un achat ou d'une vente contient les frais : il complète un prix ou des frais absents du relevé. */
      const trade = (type: "buy" | "sell") => {
        const quantity = number("quantity", "Quantité");
        const side = type === "buy" ? 1 : -1;
        const net = currency() === "EUR" && cell("amount") ? new Decimal(number("amount", "Montant")) : null;
        if (!cell("price") && net && !new Decimal(quantity).isZero()) {
          const fees = number("fees", "Frais", "0");
          return { quantity, price: net.minus(new Decimal(fees).times(side)).div(quantity).toDecimalPlaces(6).toFixed(), fees };
        }
        const price = number("price", "Prix");
        if (cell("fees") || !net) return { quantity, price, fees: number("fees", "Frais", "0") };
        const gross = new Decimal(quantity).times(price);
        const fees = net.minus(gross).times(side);
        // Un prix arrondi laisse quelques centimes d'écart. Au-delà, une colonne est mal choisie.
        const slack = Decimal.max(gross.times("0.005"), "0.05");
        if (fees.lt(slack.neg()) || fees.gt(Decimal.max(gross.times("0.05"), 20))) throw new InvalidEvent("Montant, quantité et prix ne vont pas ensemble");
        return { quantity, price, fees: Decimal.max(0, fees).toDecimalPlaces(2).toFixed() };
      };
      const currency = () => cell("currency").toUpperCase() || "EUR";
      try {
        const guessed = guessType(cell("type"));
        // « Virement » ne dit pas le sens : c'est le signe du montant qui le donne.
        const type = guessed === "deposit" && parseAmount(cell("amount"))?.startsWith("-") ? "withdrawal" : guessed;
        if (!type) throw new InvalidEvent(`Type d'opération non reconnu : « ${cell("type")} »`);
        const date = parseDate(cell("date"));
        if (!date) throw new InvalidEvent(`Date illisible : « ${cell("date")} »`);
        if (currency() !== "EUR" && !cell("rate")) throw new InvalidEvent(`Taux de change manquant pour ${currency()}`);
        const assetId = cell("assetId") || cell("assetName");
        const asset = assetId ? { id: assetId, name: cell("assetName") || assetId } : undefined;
        const common = {
          accountId: context.accountId,
          currency: currency(),
          rate: currency() === "EUR" ? "1" : number("rate", "Taux de change"),
          asset,
        };
        if (type === "split") throw new InvalidEvent("Division de titre : à saisir à la main");
        const payload =
          type === "buy" || type === "sell"
            ? { ...common, ...trade(type) }
            : { ...common, amount: number("amount", "Montant") };
        const event = parseEvent({
          id: `csv-${await digest(`${content}#${occurrence}`)}`,
          type,
          date,
          recordedAt: new Date(start + (descending ? rows.length - index : index)).toISOString(),
          deviceId: context.deviceId,
          payload,
        });
        return { line, event };
      } catch (error) {
        if (error instanceof InvalidEvent) return { line, error: error.message };
        throw error;
      }
    }),
  );
}
