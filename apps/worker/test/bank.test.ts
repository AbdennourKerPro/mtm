import { computePortfolio, type LedgerEvent } from "@mtm/core";
import { decodeProtectedHeader, exportPKCS8, exportSPKI, generateKeyPair, importSPKI, jwtVerify } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { describeAccount, nameAccounts, normalizeKey, pickBalance } from "../src/bank.ts";
import { createApp } from "../src/index.ts";
import { tick } from "../src/schedule.ts";
import { testDatabase } from "./d1.ts";

let privateKey = "";
let publicKey = "";
beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = await exportPKCS8(pair.privateKey);
  publicKey = await exportSPKI(pair.publicKey);
});

let base: ReturnType<typeof testDatabase>;
let calls: { method: string; path: string; body: any; headers: Record<string, string> }[];
let balance: string;
let ecbReads: number;
let failure: { status: number; body: string } | null;
let sessions: number;
let extra: object[];
let required: string[];
/** Fichier quotidien de la BCE, ou null si elle ne répond pas. */
let ecb: Record<string, string> | null;
/** Ce que la banque répond pour un compte précis, sinon le solde habituel. */
let balancesOf: Record<string, { currency: string; amount: string }>;

/** Imite Enable Banking d'après sa documentation. */
const enableBanking = (async (url: string, init: RequestInit) => {
  const { pathname, hostname } = new URL(url);
  if (hostname === "www.ecb.europa.eu") {
    ecbReads++;
    if (!ecb) return new Response("", { status: 503 });
    return new Response(`<Cube><Cube time='2026-12-24'>${Object.entries(ecb).map(([c, r]) => `<Cube currency='${c}' rate='${r}'/>`).join("")}</Cube></Cube>`);
  }
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  calls.push({ method: init.method!, path: pathname, body, headers: init.headers as Record<string, string> });
  const json = (v: unknown) => new Response(JSON.stringify(v));
  if (pathname === "/aspsps")
    return json({
      aspsps: [
        { name: "Revolut", maximum_consent_validity: 90 * 86_400 },
        { name: "LCL", maximum_consent_validity: 180 * 86_400, required_psu_headers: required },
      ],
    });
  if (pathname === "/auth") return json({ url: "https://banque.example/accord" });
  if (pathname === "/sessions")
    return json({
      session_id: `s${++sessions}`,
      access: { valid_until: "2027-06-01T00:00:00Z" },
      accounts: [
        { uid: `u${sessions}`, identification_hash: "stable", name: "M. X", cash_account_type: "CACC", currency: "EUR" },
        { uid: "mad", identification_hash: "autre", cash_account_type: "CACC", currency: "MAD" },
        ...extra,
      ],
    });
  if (failure) return new Response(failure.body, { status: failure.status });
  const own = balancesOf[pathname.split("/")[2]!];
  if (own) return json({ balances: [{ balance_type: "CLBD", balance_amount: own }] });
  if (pathname.endsWith("/balances"))
    return json({
      balances: [
        { balance_type: "ITAV", balance_amount: { currency: "EUR", amount: "9999.00" } },
        { balance_type: "CLBD", balance_amount: { currency: "EUR", amount: balance } },
      ],
    });
  return json({ message: "OK" });
}) as unknown as typeof fetch;

const app = createApp(undefined, enableBanking);
const send = (path: string, body?: unknown, more: object = {}) =>
  app.request(
    `http://localhost/api${path}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: { origin: "http://localhost", "cf-connecting-ip": "203.0.113.7", "user-agent": "Test" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com", ENABLE_BANKING_APP_ID: "app-1", ENABLE_BANKING_KEY: privateKey, ...more },
  );
const link = async (bank = "LCL") => {
  await send("/bank/connect", { bank });
  const { state } = calls.findLast((c) => c.path === "/auth")!.body;
  return send(`/bank/callback?state=${state}&code=abc`);
};
const pull = async () => (await (await send("/sync", { cursor: 0, events: [], documents: [] })).json()) as any;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T10:00:00Z") });
  base = testDatabase();
  calls = [];
  balance = "1250.40";
  failure = null;
  sessions = 0;
  extra = [];
  required = ["Psu-Ip-Address", "Psu-User-Agent"];
  balancesOf = {};
  ecb = { USD: "1.25", TRY: "50" };
  ecbReads = 0;
});
afterEach(() => vi.useRealTimers());

describe("connexion bancaire", () => {
  it("ne demande que les soldes, avec un jeton signé et une durée limitée", async () => {
    const res = await send("/bank/connect", { bank: "LCL" });
    expect(await res.json()).toEqual({ url: "https://banque.example/accord" });
    const { body, headers } = calls.at(-1)!;
    expect(body.access).toEqual({ valid_until: "2027-06-24T09:00:00.000Z", balances: true, transactions: false });
    expect(body.redirect_url).toBe("http://localhost/api/bank/callback");
    const token = headers.Authorization!.slice(7);
    expect(decodeProtectedHeader(token)).toMatchObject({ kid: "app-1", alg: "RS256" });
    await jwtVerify(token, await importSPKI(publicKey, "RS256"), { issuer: "enablebanking.com", audience: "api.enablebanking.com" });
  });

  it("crée le compte, relève le solde comptable et laisse de côté une devise sans cours connu", async () => {
    expect((await link()).headers.get("location")).toBe("/comptes?banque=ok");
    const status = (await (await send("/bank/refresh", {})).json()) as any;
    expect(status.connections[0]).toMatchObject({ bank: "LCL", accounts: [expect.any(String)], skipped: ["MAD"], error: null });
    const { documents, events } = await pull();
    const [account] = documents;
    expect(account.body).toMatchObject({ name: "Compte courant LCL", pocket: "reserve" });
    expect(computePortfolio(events as LedgerEvent[]).accounts.get(account.body.id)!.cash.toFixed()).toBe("1250.4");
    expect(calls.at(-1)!.headers).toMatchObject({ "Psu-Ip-Address": "203.0.113.7", "Psu-User-Agent": "Test" });
    // Revolut n'exige rien, mais savoir que la personne est là évite de consommer son quota.
    await link("Revolut");
    await send("/bank/refresh", {});
    expect(calls.at(-1)!.headers).toMatchObject({ "Psu-Ip-Address": "203.0.113.7" });
  });

  it("n'envoie aucun en-tête si la banque en exige un que l'appareil n'a pas", async () => {
    required = ["Psu-Ip-Address", "Psu-Geo-Location"];
    await link();
    await send("/bank/refresh", {});
    expect(calls.at(-1)!.path).toMatch(/balances$/);
    expect(Object.keys(calls.at(-1)!.headers).filter((h) => h.startsWith("Psu"))).toEqual([]);
  });

  it("lit les soldes en arrière-plan, trois fois par jour au plus et sans se dire présente", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await link();
    const env = { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", ENABLE_BANKING_APP_ID: "app-1", ENABLE_BANKING_KEY: privateKey };
    const start = Date.now();
    const reads = () => calls.filter((c) => c.path.endsWith("/balances"));
    const pass = async (hours: number) => {
      vi.setSystemTime(start + hours * 3_600_000);
      await tick(env, new Date(), enableBanking);
      return reads().length;
    };
    for (let h = 0; h < 24; h += 0.5) await pass(h);
    expect(reads()).toHaveLength(3);
    expect(reads().every((c) => !Object.keys(c.headers).some((h) => h.startsWith("Psu")))).toBe(true);
    // Une lecture faite à l'ouverture repousse la suivante.
    vi.setSystemTime(start + 24 * 3_600_000);
    await send("/bank/refresh", {});
    expect([await pass(31), await pass(32.5)]).toEqual([4, 5]);
    // La banque refuse : rien avant six heures. L'accord expire : plus aucune lecture.
    failure = { status: 429, body: "ASPSP_RATE_LIMIT_EXCEEDED" };
    expect([await pass(41), await pass(46.5), await pass(49.5)]).toEqual([6, 6, 7]);
    failure = { status: 401, body: '{"error":"EXPIRED_SESSION"}' };
    expect([await pass(58), await pass(67), await pass(90)]).toEqual([8, 8, 8]);
  });

  it("espace les lectures de six heures et n'écrit pas deux fois le même solde", async () => {
    await link();
    const reads = () => calls.filter((c) => c.path.endsWith("/balances")).length;
    await send("/bank/refresh", {});
    await send("/bank/refresh", {});
    expect(reads()).toBe(1);
    vi.setSystemTime(new Date("2026-12-26T16:30:00Z"));
    await send("/bank/refresh", {});
    expect([reads(), (await pull()).events.length]).toEqual([2, 1]);
    vi.setSystemTime(new Date("2026-12-26T22:45:00Z"));
    balance = "-20.00";
    await send("/bank/refresh", {});
    const { events } = await pull();
    // 22 h 45 UTC, déjà 23 h 45 à Paris : toujours le 26.
    expect(events.map((e: any) => [e.date, e.payload.amount])).toEqual([["2026-12-26", "1250.40"], ["2026-12-26", "-20.00"]]);
  });

  it("garde le même compte et le nom choisi quand l'accord est renouvelé", async () => {
    await link();
    const [first] = (await pull()).documents;
    const renamed = { ...first, updatedAt: "2026-12-26T09:59:00Z", body: { ...first.body, name: "Mon LCL" } };
    vi.setSystemTime(new Date("2026-12-26T11:00:00Z"));
    await send("/sync", { cursor: 0, events: [], documents: [{ ...renamed, updatedAt: "2026-12-26T10:30:00Z" }] });
    await link();
    const { documents } = await pull();
    expect(documents.map((d: any) => d.body.name)).toEqual(["Mon LCL"]);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/sessions/s1" });
  });

  it("garde un compte sans devise précisée, et n'y voit pas une panne s'il n'a pas d'euros", async () => {
    extra = [
      { uid: "livret", identification_hash: "livret", product: "LIVRET A", cash_account_type: "SVGS", currency: "XXX" },
      { uid: "multi", identification_hash: "multi", details: "Voyage", cash_account_type: "CACC", currency: "XXX" },
    ];
    balancesOf = { livret: { currency: "EUR", amount: "300.00" }, multi: { currency: "GBP", amount: "5.00" } };
    await link();
    const status = (await (await send("/bank/refresh", {})).json()) as any;
    expect(status.connections[0]).toMatchObject({ accounts: Array(3).fill(expect.any(String)), skipped: ["MAD"], error: null });
    const { documents, events } = await pull();
    const savings = documents.find((d: any) => d.body.envelope === "Livret A").body;
    expect(events.map((e: any) => e.payload.amount).sort()).toEqual(["1250.40", "300.00"]);
    expect(computePortfolio(events as LedgerEvent[]).accounts.get(savings.id)!.cash.toFixed()).toBe("300");
  });

  it("suit un compte en devise au cours de la BCE, et le dirham par sa parité avec le dollar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Le même IBAN pour toutes les devises, comme chez certaines banques.
    extra = [
      { uid: "try", identification_hash: "stable", cash_account_type: "CACC", currency: "TRY" },
      { uid: "aed", identification_hash: "stable", cash_account_type: "CACC", currency: "AED" },
    ];
    balancesOf = { try: { currency: "TRY", amount: "1000.00" }, aed: { currency: "AED", amount: "459.0625" } };
    await link("Revolut");
    await send("/bank/refresh", {});
    const read = async () => {
      const { documents, events } = await pull();
      const { accounts, balances } = computePortfolio(events as LedgerEvent[]);
      return Object.fromEntries(
        documents.map(({ body }: any) => [body.name, [body.currency, balances.get(body.id)?.amount, accounts.get(body.id)?.cash.toDecimalPlaces(2).toFixed()]]),
      );
    };
    expect(await read()).toEqual({
      "Compte courant Revolut": [undefined, "1250.40", "1250.4"],
      "Compte courant Revolut (TRY)": ["TRY", "1000.00", "20"],
      "Compte courant Revolut (AED)": ["AED", "459.0625", "100"],
    });
    expect(ecbReads).toBe(1);
    // Seul le cours a bougé : la valeur en euros suit. Le compte en euros n'est pas réécrit.
    const before = (await pull()).events.length;
    ecb = { USD: "1.25", TRY: "40" };
    vi.setSystemTime(new Date("2026-12-26T16:30:00Z"));
    await send("/bank/refresh", {});
    expect((await read())["Compte courant Revolut (TRY)"]![2]).toBe("25");
    expect((await pull()).events).toHaveLength(before + 1);
    // La BCE ne répond plus : le dernier cours connu sert encore.
    ecb = null;
    balancesOf.try = { currency: "TRY", amount: "2000.00" };
    vi.setSystemTime(new Date("2026-12-27T10:00:00Z"));
    await send("/bank/refresh", {});
    expect((await read())["Compte courant Revolut (TRY)"]![2]).toBe("50");
  });

  it("relève les euros même si aucun cours n'est connu", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    extra = [{ uid: "try", identification_hash: "t", cash_account_type: "CACC", currency: "TRY" }];
    balancesOf = { try: { currency: "TRY", amount: "1000.00" } };
    ecb = null;
    await link("Revolut");
    const status = (await (await send("/bank/refresh", {})).json()) as any;
    expect(status.connections[0].error).toBeNull();
    expect((await pull()).events.map((e: any) => e.payload.amount)).toEqual(["1250.40"]);
  });

  it("ne compte ni les cartes ni les crédits", async () => {
    extra = [
      { uid: "carte", identification_hash: "carte", cash_account_type: "CARD", currency: "XXX" },
      { uid: "pret", identification_hash: "pret", cash_account_type: "LOAN", currency: "EUR" },
    ];
    await link();
    const status = (await (await send("/bank/refresh", {})).json()) as any;
    expect(status.connections[0]).toMatchObject({ accounts: [expect.any(String)], skipped: ["MAD", "carte", "crédit"], error: null });
    expect((await pull()).documents).toHaveLength(1);
  });

  it("distingue deux comptes du même type, sans toucher à un nom choisi", async () => {
    extra = [{ uid: "b", identification_hash: "b", cash_account_type: "CACC", currency: "EUR" }];
    const names = async () => (await pull()).documents.map((d: any) => d.body.name).sort();
    await link("Revolut");
    expect(await names()).toEqual(["Compte courant Revolut (1)", "Compte courant Revolut (2)"]);
    // Des comptes créés avant cette règle portent le même nom ; l'un d'eux a été renommé.
    const [first, second] = (await pull()).documents;
    vi.setSystemTime(new Date("2026-12-26T11:00:00Z"));
    const rename = (d: any, name: string) => ({ ...d, updatedAt: "2026-12-26T10:30:00Z", body: { ...d.body, name } });
    await send("/sync", { cursor: 0, events: [], documents: [rename(first, "Mon Revolut"), rename(second, "Compte courant Revolut")] });
    await link("Revolut");
    expect((await names()).filter((n: string) => n !== "Mon Revolut")).toEqual([expect.stringMatching(/^Compte courant Revolut \([12]\)$/)]);
    expect(await names()).toContain("Mon Revolut");
  });

  it("refuse un retour inconnu, déjà utilisé ou trop ancien", async () => {
    await send("/bank/connect", { bank: "LCL" });
    const { state } = calls.at(-1)!.body;
    const back = async (s: string) => (await send(`/bank/callback?state=${s}&code=abc`)).headers.get("location");
    expect(await back("inventé")).toBe("/comptes?banque=erreur");
    expect((await send(`/bank/callback?state=${state}&error=access_denied`)).headers.get("location")).toBe("/comptes?banque=refus");
    expect(await back(state)).toBe("/comptes?banque=ok");
    expect(await back(state)).toBe("/comptes?banque=erreur");
    await send("/bank/connect", { bank: "LCL" });
    vi.setSystemTime(new Date("2026-12-26T10:31:00Z"));
    expect(await back(calls.at(-1)!.body.state)).toBe("/comptes?banque=erreur");
  });

  it("dit pourquoi une lecture échoue, sans toucher au dernier solde", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await link();
    await send("/bank/refresh", {});
    const attempt = async (at: string, f: typeof failure) => {
      vi.setSystemTime(new Date(at));
      failure = f;
      return ((await (await send("/bank/refresh", {})).json()) as any).connections[0];
    };
    expect(await attempt("2026-12-26T17:00:00Z", { status: 500, body: "panne" })).toMatchObject({ error: "échec", fetchedAt: "2026-12-26T10:00:00.000Z" });
    // Nouvel essai possible après un quart d'heure.
    expect((await attempt("2026-12-26T17:20:00Z", { status: 429, body: "ASPSP_RATE_LIMIT_EXCEEDED" })).error).toBe("limite");
    expect((await attempt("2026-12-27T00:00:00Z", { status: 401, body: '{"error":"EXPIRED_SESSION"}' })).error).toBe("expiré");
    expect((await pull()).events).toHaveLength(1);
  });

  it("se déconnecte en fermant l'accord, et garde l'historique", async () => {
    await link();
    await send("/bank/refresh", {});
    const status = (await (await send("/bank/disconnect", { id: "s1" })).json()) as any;
    expect(status.connections).toEqual([]);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/sessions/s1" });
    expect((await pull()).events).toHaveLength(1);
  });

  it("reste inactive sans secrets et refuse un autre site", async () => {
    const off = { ENABLE_BANKING_APP_ID: undefined, ENABLE_BANKING_KEY: undefined };
    expect(await (await send("/bank", undefined, off)).json()).toMatchObject({ configured: false, connections: [] });
    expect((await send("/bank/connect", { bank: "LCL" }, off)).status).toBe(409);
    const foreign = await app.request("http://localhost/api/bank/refresh", { method: "POST", headers: { origin: "https://pirate.example" } }, { DB: base.db, DEV_EMAIL: "moi@example.com", ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" });
    expect(foreign.status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("accepte une clé collée sur une seule ligne", () => {
    expect(normalizeKey(privateKey.replaceAll("\n", " "))).toBe(privateKey.trim());
    expect(normalizeKey(privateKey.replaceAll("\n", "\\n"))).toBe(privateKey.trim());
    expect(() => normalizeKey("-----BEGIN RSA PRIVATE KEY-----")).toThrow(/PKCS#1/);
  });

  it("nomme les comptes jumeaux par leur libellé, sinon par la fin de l'IBAN", () => {
    const iban = (end: string) => ({ iban: `FR76 0000 0000 ${end}` });
    expect(nameAccounts("Revolut", [{ details: "Commun" }, { details: "Perso" }, { product: "Livret A" }])).toEqual([
      "Compte courant Revolut (Commun)",
      "Compte courant Revolut (Perso)",
      "Livret A Revolut",
    ]);
    expect(nameAccounts("Revolut", [{ product: "Standard", account_id: iban("1111") }, { product: "Standard", account_id: iban("2222") }])).toEqual([
      "Compte courant Revolut (1111)",
      "Compte courant Revolut (2222)",
    ]);
  });

  it("reconnaît les livrets et préfère le solde comptable", () => {
    expect(describeAccount("LCL", { product: "LIVRET A", cash_account_type: "SVGS" }).envelope).toBe("Livret A");
    expect(describeAccount("LCL", { cash_account_type: "SVGS" }).envelope).toBe("Autre livret");
    expect(describeAccount("Boursorama Banque", { product: "LIVRET BOURSO+", cash_account_type: "CACC" }).envelope).toBe("Autre livret");
    expect(describeAccount("LCL", { name: "M. Leparc" }).envelope).toBe("Compte courant");
    expect(pickBalance([{ balance_type: "XXXX", balance_amount: { currency: "EUR", amount: "3" } }])).toBe("3");
    expect(pickBalance([{ balance_type: "CLBD", balance_amount: { currency: "USD", amount: "3" } }])).toBeUndefined();
  });
});
