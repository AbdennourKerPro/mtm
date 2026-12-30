import { type Account, BANK_DEVICE, BANK_INTERVAL_MS, type BankChoice, type BankConnection, canConvert, euroRate, type Exchange, type LedgerEvent, parseEvent } from "@mtm/core";
import { importPKCS8, SignJWT } from "jose";
import { readExchange } from "./exchange.ts";
import { insertEvents } from "./sync.ts";

/**
 * Connexion bancaire en lecture seule par Enable Banking (accès DSP2, usage personnel).
 * On demande les soldes, et les mouvements seulement si la personne l'accepte. Jamais le droit de payer.
 */
const API = "https://api.enablebanking.com";
const COUNTRY = "FR";
const MAX_CONSENT_S = 180 * 86_400;
const REQUEST_TTL_MS = 30 * 60_000;
const RETRY_MS = 15 * 60_000;

export interface BankSecrets {
  ENABLE_BANKING_APP_ID?: string;
  ENABLE_BANKING_KEY?: string;
}
export class BankError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** Un champ de formulaire peut avoir écrasé les retours à la ligne de la clé. */
export function normalizeKey(key: string) {
  if (key.includes("RSA PRIVATE KEY")) throw new BankError("Clé au format PKCS#1 : convertis-la avec openssl pkcs8 -topk8 -nocrypt");
  const body = key.replaceAll("\\n", "").replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g)?.join("\n") ?? ""}\n-----END PRIVATE KEY-----`;
}

export type Call = <T>(method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<T>;

export function bankClient(env: BankSecrets, request: typeof fetch = fetch): Call | null {
  const { ENABLE_BANKING_APP_ID: id, ENABLE_BANKING_KEY: key } = env;
  if (!id || !key) return null;
  let token: Promise<string> | undefined;
  const sign = async () =>
    new SignJWT()
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: id.trim() })
      .setIssuer("enablebanking.com")
      .setAudience("api.enablebanking.com")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(await importPKCS8(normalizeKey(key), "RS256"));
  return async <T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await request(API + path, {
      method,
      headers: { ...headers, Authorization: `Bearer ${await (token ??= sign())}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new BankError(`Enable Banking ${res.status} : ${(await res.text()).slice(0, 300)}`, res.status);
    return (await res.json()) as T;
  };
}

interface Aspsp {
  name: string;
  beta?: boolean;
  psu_types?: string[];
  /** En secondes. */
  maximum_consent_validity?: number;
  required_psu_headers?: string[];
}
interface SessionAccount {
  uid?: string | null;
  identification_hash?: string;
  name?: string | null;
  product?: string | null;
  details?: string | null;
  cash_account_type?: string;
  currency?: string;
  account_id?: { iban?: string | null } | null;
}
interface Balance {
  balance_amount: { currency: string; amount: string };
  balance_type: string;
}
interface Row {
  id: string;
  bank: string;
  valid_until: string;
  accounts: string;
  skipped: string;
  psu_headers: string;
  attempted_at: string | null;
  fetched_at: string | null;
  error: BankConnection["error"];
  moves: number;
  moves_at: string | null;
}

const banks = async (call: Call) =>
  (await call<{ aspsps: Aspsp[] }>("GET", `/aspsps?country=${COUNTRY}&psu_type=personal&service=AIS`)).aspsps;

export async function listBanks(call: Call): Promise<BankChoice[]> {
  return (await banks(call)).map((b) => ({ name: b.name, beta: b.beta === true })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export async function listConnections(db: D1Database): Promise<BankConnection[]> {
  const [result] = await db.batch<Row>([db.prepare("SELECT * FROM bank_connections ORDER BY bank")]);
  return result!.results.map((r) => ({
    id: r.id,
    bank: r.bank,
    validUntil: r.valid_until,
    fetchedAt: r.fetched_at,
    error: r.error,
    accounts: (JSON.parse(r.accounts) as Linked[]).map((l) => l.accountId),
    skipped: JSON.parse(r.skipped),
    moves: r.moves === 1,
    movesAt: r.moves_at,
  }));
}

/** Prépare la demande d'accord et renvoie la page de la banque où la donner. */
export async function connect(db: D1Database, call: Call, bank: string, moves: boolean, callback: string, now: Date) {
  const found = (await banks(call)).find((b) => b.name === bank);
  if (!found) throw new BankError("Banque inconnue");
  const seconds = Math.min(found.maximum_consent_validity ?? MAX_CONSENT_S, MAX_CONSENT_S) - 3600;
  const state = crypto.randomUUID();
  await db.batch([
    db.prepare("DELETE FROM bank_requests WHERE created_at < ?1").bind(new Date(now.getTime() - REQUEST_TTL_MS).toISOString()),
    db
      .prepare("INSERT INTO bank_requests (state, bank, psu_headers, created_at, moves) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(state, bank, JSON.stringify(found.required_psu_headers ?? []), now.toISOString(), moves ? 1 : 0),
  ]);
  const { url } = await call<{ url: string }>("POST", "/auth", {
    access: { valid_until: new Date(now.getTime() + seconds * 1000).toISOString(), balances: true, transactions: moves },
    aspsp: { name: bank, country: COUNTRY },
    psu_type: "personal",
    language: "fr",
    state,
    redirect_url: callback,
  });
  if (!url.startsWith("https://")) throw new BankError("Adresse de la banque invalide");
  return url;
}

/** Devise non précisée, ou compte en plusieurs devises : seule la lecture des soldes dira s'il contient des euros. */
const UNKNOWN_CURRENCY = "XXX";
const foreign = (a: SessionAccount) => a.currency !== undefined && a.currency !== "EUR" && a.currency !== UNKNOWN_CURRENCY;

/** Le même compte garde le même identifiant MTM quand l'accord est renouvelé. */
async function accountIdOf(a: SessionAccount) {
  const number = a.identification_hash ?? a.account_id?.iban ?? a.uid ?? "";
  // Un même IBAN peut porter un compte par devise.
  const source = foreign(a) ? `${number}:${a.currency}` : number;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)));
  return `bank-${[...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function describeAccount(bank: string, a: SessionAccount): Pick<Account, "name" | "envelope" | "pocket" | "currency"> {
  const words = [a.product, a.details, a.name].filter(Boolean).join(" ");
  const envelope: Account["envelope"] = /livret\s*a\b/i.test(words)
    ? "Livret A"
    : /\blep\b|[ée]pargne populaire/i.test(words)
      ? "LEP"
      : /\bldds?\b|d[ée]veloppement durable/i.test(words)
        ? "LDDS"
        : a.cash_account_type === "SVGS" || /\blivret\b/i.test(words)
          ? "Autre livret"
          : "Compte courant";
  const base = { envelope, pocket: "reserve" } as const;
  return foreign(a) ? { ...base, name: `${envelope} ${bank} (${a.currency})`, currency: a.currency! } : { ...base, name: `${envelope} ${bank}` };
}

/** Deux comptes de même type dans la même banque : on ajoute ce qui les distingue. */
export function nameAccounts(bank: string, accounts: SessionAccount[]) {
  const names = accounts.map((a) => describeAccount(bank, a).name);
  return accounts.map((a, i) => {
    const twins = accounts.filter((_, j) => names[j] === names[i]);
    if (twins.length === 1) return names[i]!;
    const labels = [
      (t: SessionAccount) => (t.details ?? t.product)?.trim().slice(0, 40),
      (t: SessionAccount) => t.account_id?.iban?.replace(/\s/g, "").slice(-4),
    ];
    for (const label of labels) {
      const all = twins.map(label);
      if (all.every(Boolean) && new Set(all).size === twins.length) return `${names[i]} (${label(a)})`;
    }
    return `${names[i]} (${twins.indexOf(a) + 1})`;
  });
}

/** Une carte ou un crédit n'est pas de l'argent disponible : leur solde fausserait le total. */
const NOT_CASH: Record<string, string> = { CARD: "carte", LOAN: "crédit" };
export interface Linked {
  uid: string;
  accountId: string;
  /** La banque n'a pas annoncé d'euros : ne pas en trouver n'est pas une panne. */
  unsure?: boolean;
  /** Absent pour l'euro. */
  currency?: string;
}

/** Retour de la banque : échange le code contre une session, puis crée les comptes qui manquent. */
export async function complete(db: D1Database, call: Call, state: string, code: string, now: Date) {
  const request = await db
    .prepare("DELETE FROM bank_requests WHERE state = ?1 AND created_at >= ?2 RETURNING bank, psu_headers, moves")
    .bind(state, new Date(now.getTime() - REQUEST_TTL_MS).toISOString())
    .first<{ bank: string; psu_headers: string; moves: number }>();
  if (!request) throw new BankError("Demande inconnue ou trop ancienne");
  const session = await call<{ session_id: string; accounts: SessionAccount[]; access: { valid_until: string } }>("POST", "/sessions", { code });

  const kept: SessionAccount[] = [];
  const skipped: string[] = [];
  for (const a of session.accounts) {
    if (!a.uid) continue;
    const notCash = NOT_CASH[a.cash_account_type ?? ""];
    if (notCash) skipped.push(notCash);
    else if (foreign(a) && !canConvert(a.currency!)) skipped.push(a.currency!);
    else kept.push(a);
  }
  const linked: Linked[] = [];
  const documents: { key: string; generic: string; body: Account }[] = [];
  const names = nameAccounts(request.bank, kept);
  for (const [i, a] of kept.entries()) {
    const id = await accountIdOf(a);
    const described = describeAccount(request.bank, a);
    linked.push({ uid: a.uid!, accountId: id, ...(foreign(a) ? { currency: a.currency! } : a.currency === "EUR" ? {} : { unsure: true }) });
    documents.push({ key: `account:${id}`, generic: described.name, body: { id, ...described, name: names[i]! } });
  }
  const old = (await db.batch<Row>([db.prepare("SELECT * FROM bank_connections WHERE bank = ?1").bind(request.bank)]))[0]!.results;
  await db.batch([
    db.prepare("DELETE FROM bank_connections WHERE bank = ?1").bind(request.bank),
    db
      .prepare("INSERT INTO bank_connections (id, bank, valid_until, accounts, skipped, psu_headers, moves) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(session.session_id, request.bank, session.access.valid_until, JSON.stringify(linked), JSON.stringify(skipped), request.psu_headers, request.moves),
    // Accord redonné sans les mouvements : ceux déjà lus n'ont plus à être là.
    ...(request.moves ? [] : [forgetMoves(db, [...linked, ...old.flatMap((o) => JSON.parse(o.accounts) as Linked[])])]),
    // Un compte déjà connu garde le nom et l'enveloppe choisis dans l'application.
    db
      .prepare(
        `INSERT INTO documents (key, version, updated_at, body)
         SELECT value ->> 'key', 1, ?2, value -> 'body' FROM json_each(?1) WHERE true ON CONFLICT (key) DO NOTHING`,
      )
      .bind(JSON.stringify(documents), now.toISOString()),
    // Sauf s'il porte encore le nom automatique, partagé avec un autre compte.
    db
      .prepare(
        `UPDATE documents SET version = version + 1, updated_at = ?2, body = json_set(body, '$.name', d.value -> 'body' ->> 'name')
         FROM json_each(?1) AS d
         WHERE documents.key = d.value ->> 'key' AND documents.body ->> 'name' = d.value ->> 'generic'
           AND d.value -> 'body' ->> 'name' <> d.value ->> 'generic'`,
      )
      .bind(JSON.stringify(documents), now.toISOString()),
  ]);
  // L'ancien accord ne sert plus. S'il est déjà clos, il n'y a rien à faire.
  for (const o of old) await call("DELETE", `/sessions/${encodeURIComponent(o.id)}`).catch(() => {});
}

export async function disconnect(db: D1Database, call: Call, id: string) {
  const row = await db.prepare("SELECT accounts FROM bank_connections WHERE id = ?1").bind(id).first<{ accounts: string }>();
  if (!row) return;
  try {
    await call("DELETE", `/sessions/${encodeURIComponent(id)}`);
  } catch (error) {
    // Un accord déjà clos ou expiré n'est plus à fermer. Toute autre panne doit se voir.
    if (!(error instanceof BankError) || ![401, 403, 404, 422].includes(error.status)) throw error;
  }
  await db.batch([db.prepare("DELETE FROM bank_connections WHERE id = ?1").bind(id), forgetMoves(db, JSON.parse(row.accounts) as Linked[])]);
}
const forgetMoves = (db: D1Database, accounts: Linked[]) =>
  db.prepare("DELETE FROM transactions WHERE account IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(accounts.map((l) => l.accountId)));

/** Le solde comptable d'abord : un solde « disponible » peut inclure le découvert autorisé. */
const PREFERENCE = ["ITBD", "CLBD", "XPCD", "OPBD", "ITAV", "CLAV"];
export function pickBalance(list: Balance[], currency = "EUR") {
  const own = list.filter((b) => b.balance_amount.currency === currency);
  const best = PREFERENCE.flatMap((type) => own.find((b) => b.balance_type === type) ?? [])[0];
  return (best ?? own[0])?.balance_amount.amount;
}

/** Ce que la banque peut savoir de la personne devant l'écran. L'adresse vient de Cloudflare. */
const PSU: Record<string, string> = {
  "Psu-Ip-Address": "cf-connecting-ip",
  "Psu-User-Agent": "user-agent",
  "Psu-Referer": "referer",
  "Psu-Accept": "accept",
  "Psu-Accept-Charset": "accept-charset",
  "Psu-Accept-Encoding": "accept-encoding",
  "Psu-Accept-Language": "accept-language",
};
/**
 * Annonce que la personne est présente : la lecture ne compte pas dans le quota des lectures automatiques.
 * Règle d'Enable Banking : tous les en-têtes exigés par la banque, ou aucun.
 */
export function psuHeaders(required: string[], incoming: Headers) {
  const out = Object.fromEntries(Object.entries(PSU).flatMap(([name, from]) => (incoming.get(from) ? [[name, incoming.get(from)!]] : [])));
  const sent = new Set(Object.keys(out).map((n) => n.toLowerCase()));
  return required.every((n) => sent.has(n.toLowerCase())) ? out : {};
}

/** Sans personne devant l'écran, beaucoup de banques n'acceptent que quatre lectures par jour : MTM en fait trois. */
const BACKGROUND_MS = 8 * 3600 * 1000;
const BACKGROUND_RETRY_MS = 4 * 3600 * 1000;

/**
 * Relève les soldes des connexions dont la dernière lecture est assez ancienne.
 * `incoming` : les en-têtes de l'appareil ouvert, ou null pour une lecture en arrière-plan.
 */
export async function refresh(db: D1Database, call: Call, incoming: Headers | null, now: Date, request: typeof fetch = (...args) => fetch(...args)) {
  const before = (ms: number) => new Date(now.getTime() - ms).toISOString();
  // La tentative est notée avant l'appel : deux appareils ouverts ensemble ne consomment qu'une lecture.
  const [due] = await db.batch<Row>([
    db
      .prepare(
        `UPDATE bank_connections SET attempted_at = ?1
         WHERE (attempted_at IS NULL OR attempted_at < CASE WHEN error = 'échec' THEN ?3 ELSE ?2 END)
           AND (?4 OR error IS NOT 'expiré') RETURNING *`,
      )
      .bind(now.toISOString(), before(incoming ? BANK_INTERVAL_MS : BACKGROUND_MS), before(incoming ? RETRY_MS : BACKGROUND_RETRY_MS), incoming ? 1 : 0),
  ]);
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(now);
  let exchange: Promise<Exchange | null> | undefined;
  for (const row of due!.results) {
    let error: BankConnection["error"] = null;
    const events: LedgerEvent[] = [];
    if (row.valid_until <= now.toISOString()) error = "expiré";
    else
      try {
        const headers = incoming ? psuHeaders(JSON.parse(row.psu_headers), incoming) : {};
        for (const { uid, accountId, unsure, currency = "EUR" } of JSON.parse(row.accounts) as Linked[]) {
          const { balances } = await call<{ balances: Balance[] }>("GET", `/accounts/${encodeURIComponent(uid)}/balances`, undefined, headers);
          const amount = pickBalance(balances, currency);
          if (amount === undefined && unsure) continue;
          if (amount === undefined) throw new BankError(`Aucun solde en ${currency}`);
          const rates = currency === "EUR" ? null : await (exchange ??= readExchange(db, request, now));
          const rate = currency === "EUR" ? "1" : rates && euroRate(rates, currency);
          if (!rate) {
            // La banque a répondu : l'ancien solde reste, et les autres comptes sont relevés.
            console.error(`Cours inconnu (${currency})`);
            continue;
          }
          const last = await db
            .prepare(
              `SELECT occurred_on AS date, payload ->> 'amount' AS amount, payload ->> 'rate' AS rate FROM events
               WHERE type = 'balance' AND payload ->> 'accountId' = ?1 ORDER BY seq DESC LIMIT 1`,
            )
            .bind(accountId)
            .first<{ date: string; amount: string; rate: string }>();
          if (last?.date === date && last.amount === amount && last.rate === rate) continue;
          events.push(
            parseEvent({
              id: `bank:${accountId}:${now.toISOString()}`,
              type: "balance",
              date,
              recordedAt: now.toISOString(),
              deviceId: BANK_DEVICE,
              payload: { accountId, currency, rate, amount },
            }),
          );
        }
      } catch (e) {
        console.error(`Lecture des soldes impossible (${row.bank})`, e);
        if (e instanceof BankError && e.status === 429) error = "limite";
        else error = e instanceof BankError && /(EXPIRED|CLOSED|REVOKED|INVALID)_SESSION|SESSION_(EXPIRED|CLOSED|REVOKED)/.test(e.message) ? "expiré" : "échec";
      }
    await db.batch([
      ...(events.length > 0 ? [insertEvents(db, events)] : []),
      db
        .prepare("UPDATE bank_connections SET error = ?2, fetched_at = CASE WHEN ?2 IS NULL THEN ?3 ELSE fetched_at END WHERE id = ?1")
        .bind(row.id, error, now.toISOString()),
    ]);
  }
}
