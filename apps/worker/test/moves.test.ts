import type { AdviceBundle } from "@mtm/core";
import { exportPKCS8, generateKeyPair } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Env } from "../src/index.ts";
import { toMoves, type Transaction } from "../src/moves.ts";
import { tick } from "../src/schedule.ts";
import { sync } from "../src/sync.ts";
import { testDatabase } from "./d1.ts";

let key = "";
beforeAll(async () => {
  key = await exportPKCS8((await generateKeyPair("RS256", { extractable: true })).privateKey);
});

const t = (day: string, amount: string, label: string, more: Partial<Transaction> = {}): Transaction => ({
  entry_reference: `${day}-${label}`,
  transaction_amount: { currency: "EUR", amount: amount.replace("-", "") },
  credit_debit_indicator: amount.startsWith("-") ? "DBIT" : "CRDT",
  status: "BOOK",
  booking_date: day,
  remittance_information: [label],
  ...more,
});
let base: ReturnType<typeof testDatabase>;
let env: Env;
let list: Transaction[];
let reads: URLSearchParams[];
/** Réponse forcée de la lecture des mouvements. */
let refuse: (q: URLSearchParams) => number | null;
let access: { transactions: boolean };
let sessions: number;
let claude: { system: string; messages: { content: string }[] }[];

const request = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
  if (url.hostname === "api.anthropic.com") {
    const params = JSON.parse(String(init.body)).requests[0].params;
    claude.push(params);
    return json({ id: `b${claude.length}`, type: "message_batch", processing_status: "in_progress" });
  }
  if (url.hostname !== "api.enablebanking.com") return new Response("", { status: 503 });
  if (url.pathname === "/aspsps") return json({ aspsps: [{ name: "LCL" }] });
  if (url.pathname === "/auth") return (access = JSON.parse(String(init.body)).access), json({ url: "https://banque.example/accord" });
  if (url.pathname === "/sessions")
    return json({
      session_id: `s${++sessions}`,
      access: { valid_until: "2027-06-01T00:00:00Z" },
      accounts: [
        { uid: "u", identification_hash: "stable", cash_account_type: "CACC", currency: "EUR" },
        { uid: "usd", identification_hash: "autre", cash_account_type: "CACC", currency: "USD" },
      ],
    });
  if (url.pathname.endsWith("/balances")) return json({ balances: [{ balance_type: "CLBD", balance_amount: { currency: url.pathname.includes("/usd/") ? "USD" : "EUR", amount: "900.00" } }] });
  if (url.pathname.endsWith("/transactions")) {
    expect(url.pathname).toBe("/accounts/u/transactions");
    reads.push(url.searchParams);
    const status = refuse(url.searchParams);
    if (status) return new Response("PRLV SECRET", { status });
    const inside = list.filter((x) => x.booking_date! >= url.searchParams.get("date_from")!);
    const page = Number(url.searchParams.get("continuation_key") ?? 0);
    return json({ transactions: inside.slice(page * 3, page * 3 + 3), continuation_key: inside.length > page * 3 + 3 ? String(page + 1) : null });
  }
  return json({ message: "OK" });
}) as unknown as typeof fetch;

const app = createApp(undefined, request);
const send = (path: string, body?: unknown) =>
  app.request(`http://localhost/api${path}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
const link = async (moves: boolean) => {
  await send("/bank/connect", { bank: "LCL", moves });
  const { state } = (await base.db.prepare("SELECT state FROM bank_requests").first<{ state: string }>())!;
  await send(`/bank/callback?state=${state}&code=x`);
};
const stored = () => base.sqlite.prepare("SELECT day, amount, label FROM transactions ORDER BY day, id").all() as { day: string; amount: string; label: string }[];
const bundle = async () => (await (await send("/advice")).json()) as AdviceBundle;
const at = (iso: string) => vi.setSystemTime(new Date(iso));
const run = (iso: string) => (at(iso), tick(env, new Date(), request));
const months = ["2026-10", "2026-11", "2026-12"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T10:00:00Z") });
  base = testDatabase();
  env = { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com", ENABLE_BANKING_APP_ID: "app", ENABLE_BANKING_KEY: key };
  list = months.flatMap((m) => [t(`${m}-02`, "-700.00", "LOYER"), t(`${m}-28`, "2000.00", "SALAIRE", { debtor: { name: "ACME" } })]);
  reads = [];
  refuse = () => null;
  sessions = 0;
  claude = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("lecture des mouvements", () => {
  it("garde le signe, le nom et le jour, et écarte ce qui n'est pas définitif", () => {
    const coffee = t("2026-12-01", "-2.50", "CAFE", { entry_reference: null });
    expect(
      toMoves("c", [
        t("2026-12-01", "-10.00", "PRLV  EDF ", { creditor: { name: "EDF" }, debtor: { name: "Moi" } }),
        coffee,
        coffee,
        t("2026-12-01", "-9.00", "ATTENTE", { status: "PDNG" }),
        t("2026-12-01", "-9.00", "DOLLARS", { transaction_amount: { currency: "USD", amount: "9.00" } }),
        t("2026-12-01", "5.00", "", { booking_date: null, value_date: "2026-12-03", remittance_information: null, bank_transaction_code: { description: "Virement" } }),
      ]),
    ).toEqual([
      { account: "c", id: "r:2026-12-01-PRLV  EDF ", day: "2026-12-01", amount: -10, label: "PRLV EDF", party: "EDF" },
      { account: "c", id: "c:2026-12-01:-2.5:CAFE:", day: "2026-12-01", amount: -2.5, label: "CAFE", party: null },
      { account: "c", id: "c:2026-12-01:-2.5:CAFE::2", day: "2026-12-01", amount: -2.5, label: "CAFE", party: null },
      { account: "c", id: "r:2026-12-01-", day: "2026-12-03", amount: 5, label: "Virement", party: null },
    ]);
  });

  it("ne lit rien sans accord", async () => {
    await link(false);
    expect(access.transactions).toBe(false);
    await send("/bank/refresh", {});
    await run("2026-12-30T10:30:00Z");
    expect(reads).toEqual([]);
    expect((await bundle()).flows).toBeNull();
    await send("/bank/connect", { bank: "LCL", moves: "oui" });
    expect(access.transactions).toBe(false);
  });

  it("lit un an dès le retour de la banque, puis cinq jours par jour, sans doublon", async () => {
    await link(true);
    expect(access.transactions).toBe(true);
    const status = (await (await send("/bank/refresh", {})).json()) as any;
    expect(status.connections[0]).toMatchObject({ moves: true, movesAt: "2026-12-30T10:00:00.000Z", error: null });
    expect(reads.map((q) => [q.get("date_from"), q.get("strategy"), q.get("continuation_key")])).toEqual([["2025-12-30", "longest", null], ["2025-12-30", "longest", "1"]]);
    expect(stored()).toHaveLength(6);
    await run("2026-12-30T20:00:00Z");
    expect(reads).toHaveLength(2);
    // La banque corrige un libellé : la ligne est remplacée.
    list = [...list.slice(0, -1), t("2026-12-28", "2000.00", "SALAIRE DECEMBRE"), t("2026-12-31", "-4.00", "CAFE")];
    await run("2026-12-31T10:00:00Z");
    expect(reads.at(-1)!.get("date_from")).toBe("2026-12-23");
    expect(reads.at(-1)!.get("strategy")).toBeNull();
    expect(stored().slice(-2)).toEqual([{ day: "2026-12-28", amount: "2000", label: "SALAIRE DECEMBRE" }, { day: "2026-12-31", amount: "-4", label: "CAFE" }]);
    expect(stored()).toHaveLength(7);
    expect((await bundle()).flows).toMatchObject({ readOn: "2026-12-31", months: [{ month: "2026-10" }, { month: "2026-11" }, { month: "2026-12", in: 2000, out: 704 }] });
  });

  it("se contente de 90 jours si la banque refuse un an", async () => {
    refuse = (q) => (q.get("date_from")! < "2026-09" ? 422 : null);
    await link(true);
    await run("2026-12-30T10:30:00Z");
    expect(reads.slice(0, 2).map((q) => q.get("date_from"))).toEqual(["2025-12-30", "2026-10-01"]);
    expect(stored()).toHaveLength(6);
  });

  it("garde les soldes quand les mouvements échouent, et n'écrit pas la réponse dans le journal", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    refuse = () => 500;
    await link(true);
    await run("2026-12-30T10:30:00Z");
    const [c] = ((await (await send("/bank")).json()) as any).connections;
    expect(c).toMatchObject({ error: null, fetchedAt: "2026-12-30T10:30:00.000Z", movesAt: null });
    expect(JSON.stringify(log.mock.calls.filter(([m]) => String(m).includes("mouvements")))).not.toContain("SECRET");
    refuse = () => null;
    await run("2026-12-30T11:00:00Z");
    expect(reads).toHaveLength(1);
    await run("2026-12-30T15:00:00Z");
    expect(stored()).toHaveLength(6);
  });

  it("efface les mouvements quand l'accord est redonné sans eux, ou la banque déconnectée", async () => {
    await link(true);
    await send("/bank/refresh", {});
    expect(stored()).toHaveLength(6);
    await link(false);
    expect(stored()).toEqual([]);
    await link(true);
    await send("/bank/refresh", {});
    expect(stored()).toHaveLength(6);
    const { connections } = (await (await send("/bank")).json()) as any;
    await send("/bank/disconnect", { id: connections[0].id });
    expect(stored()).toEqual([]);
  });
});

describe("veille et bilan", () => {
  const save = (k: string, body: unknown) => sync(env.DB, { cursor: 0, events: [], documents: [{ key: k, updatedAt: new Date().toISOString(), body }] }, new Date());
  const profile = { income: 2000, expenses: 1400, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await save("profile", profile);
    await save("account:l", { id: "l", name: "Livret A", envelope: "Livret A", pocket: "reserve" });
  });

  it("annonce la paie, puis coche la semaine quand le virement est vu", async () => {
    await link(true);
    await base.db.prepare("INSERT INTO advice (kind, written_at, body, input) VALUES ('conseils', '2026-12-28T06:00:00Z', ?1, '')").bind(JSON.stringify({ long: { title: "Verse {montant}", why: "", amount: "cushionPayment" }, changes: [], guides: [] })).run();
    await run("2026-12-30T10:30:00Z");
    expect((await bundle()).signals.map((s) => s.key)).toContain("paie:2026-12");
    list.push(t("2026-12-30", "-600.00", "VIR LIVRET A"));
    await run("2026-12-31T10:00:00Z");
    const { signals } = await bundle();
    expect(signals.find((s) => s.key === "geste:2026-12")).toMatchObject({ verified: true, data: { amount: 600 } });
    expect(signals.find((s) => s.key === "paie:2026-12")!.readAt).not.toBeNull();
    const { documents } = (await (await send("/sync", { cursor: 0, events: [], documents: [] })).json()) as any;
    expect(documents.find((d: any) => d.key === "week:2026-S53").body).toEqual({ done: ["long"] });
  });

  it("demande un seul bilan, au début du mois, avec des totaux arrondis et aucun libellé", async () => {
    env.ANTHROPIC_API_KEY = "cle";
    await link(true);
    await run("2026-12-30T10:30:00Z");
    const reviews = () => claude.filter((p) => p.system.includes("bilan du mois écoulé"));
    expect(reviews()).toEqual([]);
    await run("2027-01-01T08:00:00Z");
    await run("2027-01-01T09:00:00Z");
    expect(reviews()).toHaveLength(1);
    const text = reviews()[0]!.messages[0]!.content;
    expect(text).toMatch(/2026-12 : 2\s000 € d'entrées, 700 € de sorties/);
    expect(text).not.toMatch(/LOYER|SALAIRE|ACME|LCL/i);
    // Les conseils aussi ne reçoivent que ces totaux.
    expect(JSON.stringify(claude)).not.toMatch(/LOYER|ACME/);
  });
});
