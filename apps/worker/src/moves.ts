import { type Account, flowsOf, type FlowView, type Move, moveRules } from "@mtm/core";
import { BankError, type Call, type Linked, psuHeaders } from "./bank.ts";
import { parisDay } from "./contents.ts";

/** Un mouvement tel qu'Enable Banking le transmet. */
export interface Transaction {
  /** Stable pour un compte, mais facultatif. */
  entry_reference?: string | null;
  transaction_amount: { currency: string; amount: string };
  credit_debit_indicator: "CRDT" | "DBIT";
  status?: string;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  creditor?: { name?: string | null } | null;
  debtor?: { name?: string | null } | null;
  remittance_information?: string[] | null;
  bank_transaction_code?: { description?: string | null } | null;
}
interface Row {
  id: string;
  bank: string;
  accounts: string;
  psu_headers: string;
}

const DAY = 86_400_000;
/** Une lecture par jour suffit : la paie et les prélèvements tombent une fois par jour. */
const DAILY_MS = 20 * 3600 * 1000;
const RETRY_MS = { present: 15 * 60_000, background: 4 * 3600 * 1000 };
/** Une banque peut ajouter ou corriger un mouvement quelques jours après. */
const OVERLAP_DAYS = 5;
const FIRST_DAYS = 365;
/** Sans validation récente, beaucoup de banques ne donnent pas plus. */
const FALLBACK_DAYS = 90;
const KEPT_DAYS = 400;
/** L'offre gratuite de Cloudflare limite les appels d'un passage. */
const MAX_PAGES = 12;

const short = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, 140);

/** Seuls les mouvements en euros et comptabilisés : un paiement en attente peut encore changer ou disparaître. */
export function toMoves(account: string, list: Transaction[]): Move[] {
  const seen = new Map<string, number>();
  return list.flatMap((t): Move[] => {
    const day = (t.booking_date ?? t.value_date ?? t.transaction_date)?.slice(0, 10);
    const size = Math.abs(Number(t.transaction_amount.amount));
    if ((t.status && t.status !== "BOOK") || t.transaction_amount.currency !== "EUR" || !day || !/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(size) || size === 0) return [];
    const amount = t.credit_debit_indicator === "DBIT" ? -size : size;
    const party = short((amount < 0 ? t.creditor?.name : t.debtor?.name) ?? "") || null;
    const label = short(t.remittance_information?.join(" ") ?? "") || short(t.bank_transaction_code?.description ?? "");
    const base = t.entry_reference ? `r:${t.entry_reference}` : `c:${day}:${amount}:${label}:${party ?? ""}`;
    // Deux cafés au même prix le même jour sont deux mouvements.
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    if (n > 1 && t.entry_reference) return [];
    return [{ account, id: n === 1 ? base : `${base}:${n}`, day, amount, label, party }];
  });
}

async function pages(call: Call, uid: string, from: string, longest: boolean, headers: Record<string, string>) {
  const list: Transaction[] = [];
  let next: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const query = new URLSearchParams({ date_from: from, ...(longest ? { strategy: "longest" } : {}), ...(next ? { continuation_key: next } : {}) });
    const page: { transactions?: Transaction[]; continuation_key?: string | null } = await call("GET", `/accounts/${encodeURIComponent(uid)}/transactions?${query}`, undefined, headers);
    list.push(...(page.transactions ?? []));
    next = page.continuation_key ?? null;
    if (!next) break;
  }
  return list;
}

/**
 * Relève les mouvements des banques qui l'ont accepté : tout de suite après l'accord, puis une fois par jour.
 * Une panne ici ne touche ni les soldes ni l'état de la connexion.
 */
export async function readMoves(db: D1Database, call: Call, incoming: Headers | null, now: Date) {
  const before = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const [due] = await db.batch<Row>([
    db
      .prepare(
        `UPDATE bank_connections SET moves_tried_at = ?1
         WHERE moves = 1 AND error IS NOT 'expiré' AND valid_until > ?1
           AND (moves_at IS NULL OR moves_at < ?2) AND (moves_tried_at IS NULL OR moves_tried_at < ?3)
         RETURNING id, bank, accounts, psu_headers`,
      )
      .bind(now.toISOString(), before(DAILY_MS), before(incoming ? RETRY_MS.present : RETRY_MS.background)),
  ]);
  const since = (days: number) => parisDay(new Date(now.getTime() - days * DAY));
  for (const row of due!.results)
    try {
      const headers = incoming ? psuHeaders(JSON.parse(row.psu_headers), incoming) : {};
      for (const { uid, accountId, currency } of JSON.parse(row.accounts) as Linked[]) {
        // Un compte en devise n'entre pas dans ces calculs : inutile de lire son détail.
        if (currency) continue;
        const last = await db.prepare("SELECT max(day) AS day FROM transactions WHERE account = ?1").bind(accountId).first<{ day: string | null }>();
        let from = last?.day ? parisDay(new Date(Date.parse(last.day) - OVERLAP_DAYS * DAY)) : since(FIRST_DAYS);
        let list: Transaction[];
        try {
          list = await pages(call, uid, from, !last?.day, headers);
        } catch (error) {
          if (last?.day || !(error instanceof BankError) || ![400, 422].includes(error.status)) throw error;
          from = since(FALLBACK_DAYS);
          list = await pages(call, uid, from, false, headers);
        }
        const moves = toMoves(accountId, list);
        await db.batch([
          // La période relue est remplacée en entier : un libellé corrigé par la banque ne crée pas de doublon.
          ...(moves.length > 0 ? [db.prepare("DELETE FROM transactions WHERE account = ?1 AND day >= ?2").bind(accountId, from)] : []),
          db
            .prepare(
              `INSERT INTO transactions (account, id, day, amount, label, party)
               SELECT value ->> 'account', value ->> 'id', value ->> 'day', value ->> 'amount', value ->> 'label', value ->> 'party'
               FROM json_each(?1) WHERE true ON CONFLICT (account, id) DO UPDATE SET day = excluded.day, amount = excluded.amount, label = excluded.label, party = excluded.party`,
            )
            .bind(JSON.stringify(moves)),
          db.prepare("DELETE FROM transactions WHERE day < ?1").bind(since(KEPT_DAYS)),
        ]);
      }
      await db.batch([db.prepare("UPDATE bank_connections SET moves_at = ?2 WHERE id = ?1").bind(row.id, now.toISOString())]);
    } catch (error) {
      // Jamais le contenu d'une réponse : il pourrait contenir des mouvements.
      console.error(`Lecture des mouvements impossible (${row.bank})`, error instanceof BankError ? error.status : error instanceof Error ? error.name : "erreur inconnue");
    }
}

/** Ce que les mouvements disent aujourd'hui. Null sans accord, ou tant que rien n'a été lu. */
export async function readFlows(db: D1Database, now: Date): Promise<FlowView | null> {
  const [read, stored, settings] = await db.batch<Record<string, string>>([
    // Un mois n'est complet que si toutes les banques encore reliées ont été relues depuis sa fin.
    db.prepare("SELECT coalesce(min(CASE WHEN error IS NOT 'expiré' THEN moves_at END), max(moves_at)) AS at FROM bank_connections WHERE moves = 1"),
    db.prepare("SELECT account, id, day, amount, label, party FROM transactions"),
    db.prepare("SELECT key, body FROM documents WHERE key LIKE 'account:%' OR key = 'mouvements'"),
  ]);
  const at = read!.results[0]?.at;
  if (!at) return null;
  const documents = settings!.results.map((d) => ({ key: d.key!, body: JSON.parse(d.body!) as unknown }));
  const accounts = documents.filter((d) => d.key.startsWith("account:")).map((d) => d.body as Account);
  const moves = stored!.results.map((r) => ({ ...(r as unknown as Move), amount: Number(r.amount) }));
  return flowsOf(moves, accounts, moveRules(documents.find((d) => d.key === "mouvements")?.body), parisDay(now), parisDay(new Date(at)));
}
