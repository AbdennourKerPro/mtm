import { type AdviceBundle, type Fill, type Order, REFERENCE } from "@mtm/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Env } from "../src/index.ts";
import { lastSession } from "../src/prices.ts";
import { tick } from "../src/schedule.ts";
import { sync } from "../src/sync.ts";
import { testDatabase } from "./d1.ts";

let base: ReturnType<typeof testDatabase>;
let env: Env;
let calls: { asset: string; from: string }[];
let status: number;
let searches: string[];
let found: Record<string, object[]>;
let bars: Record<string, { date: string; open: number; high: number; low: number; close: number }[]>;
const request = (async (input: string) => {
  const url = new URL(String(input));
  if (url.hostname !== "eodhd.com") return new Response("", { status: 503 });
  const asset = url.pathname.split("/").at(-1)!.replace(".PA", "");
  if (url.pathname.startsWith("/api/search/")) {
    searches.push(asset);
    return status === 200 ? Response.json(found[asset] ?? []) : new Response("non", { status });
  }
  const from = url.searchParams.get("from")!;
  calls.push({ asset, from });
  if (status !== 200) return new Response("non", { status });
  return Response.json((bars[asset] ?? []).filter((b) => b.date >= from));
}) as unknown as typeof fetch;
const flat = (date: string, close: number, low = close) => ({ date, open: close, high: close, low, close });
const order = (id: string, o: Partial<Order> = {}): Order => ({
  id, asset: "AI", quantity: 5, kind: "marché", limit: null, why: "x", horizon: "semaines", placedAt: "2027-01-04T10:00:00Z",
  exits: [{ at: "2027-01-04T10:00:00Z", price: 90 }], broken: [], sale: null, ...o,
});
const save = (key: string, body: unknown) => sync(env.DB, { cursor: 0, events: [], documents: [{ key, updatedAt: "2027-01-04T10:00:00Z", body }] }, new Date("2027-01-04T10:00:00Z"));
const fill = async (id: string) => (await sync(env.DB, { cursor: 0, events: [], documents: [] }, new Date())).documents.find((d) => d.key === `fill:${id}`)?.body as Fill | undefined;
const at = (iso: string) => tick(env, new Date(iso), request);

beforeEach(async () => {
  base = testDatabase();
  env = { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com", EODHD_API_KEY: "cle-secrete" };
  calls = [];
  status = 200;
  searches = [];
  found = {};
  bars = { AI: [flat("2027-01-04", 100), flat("2027-01-05", 95, 88)], [REFERENCE]: [flat("2027-01-04", 30), flat("2027-01-05", 31)] };
  vi.spyOn(console, "error").mockImplementation(() => {});
  await save("active", { startedOn: "2027-01-01", lessons: {}, simulationOn: "2027-01-04" });
});
afterEach(() => vi.restoreAllMocks());

describe("cours de Bourse", () => {
  it("connaît la dernière séance publiée", () => {
    expect(lastSession(new Date("2027-01-04T19:00:00Z"))).toEqual({ session: "2027-01-01", slot: "2027-01-01 matin" });
    expect(lastSession(new Date("2027-01-04T20:00:00Z"))).toEqual({ session: "2027-01-04", slot: "2027-01-04 soir" });
    expect(lastSession(new Date("2027-01-10T12:00:00Z")).session).toBe("2027-01-08");
  });
  it("lit chaque titre une fois par séance, puis exécute les ordres", async () => {
    bars.AI = [flat("2027-01-04", 100)];
    await save("order:a", order("a"));
    await at("2027-01-04T20:00:00Z");
    await at("2027-01-04T20:30:00Z");
    expect(calls.map((c) => c.asset)).toEqual([REFERENCE, "AI"]);
    expect(await fill("a")).toMatchObject({ state: "ouvert", bought: { day: "2027-01-04", price: 100 } });
  });
  it("vend au cours de sortie le jour suivant, sans relire l'historique", async () => {
    bars.AI = [flat("2027-01-04", 100)];
    await save("order:a", order("a"));
    await at("2027-01-04T20:00:00Z");
    bars.AI.push({ date: "2027-01-05", open: 98, high: 98, low: 88, close: 95 });
    await at("2027-01-05T20:00:00Z");
    expect(calls.at(-1)).toEqual({ asset: "AI", from: "2027-01-05" });
    expect(await fill("a")).toEqual({ state: "clos", bought: { day: "2027-01-04", price: 100 }, sold: { day: "2027-01-05", price: 90, by: "sortie" } });
  });
  it("n'épuise pas les lectures un jour férié", async () => {
    bars = {};
    for (let h = 0; h < 48; h++) await at(new Date(Date.parse("2027-01-04T20:00:00Z") + h * 1_800_000).toISOString());
    expect(calls).toHaveLength(2);
  });
  it("s'arrête quand la clé est refusée, sans jamais écrire la clé dans un journal", async () => {
    status = 401;
    await save("order:a", order("a"));
    await at("2027-01-04T20:00:00Z");
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("cle-secrete");
    const bundle = (await (await createApp().request("http://localhost/api/advice", {}, env)).json()) as AdviceBundle;
    expect(bundle.market).toMatchObject({ configured: true, error: "EODHD refuse la clé de MTM" });
    expect(JSON.stringify(bundle)).not.toContain("cle-secrete");
  });
  it("ne lit rien sans clé, ni avant le début de la simulation", async () => {
    await save("active", { startedOn: "2027-01-01", lessons: {} });
    base.sqlite.exec(`UPDATE documents SET body = '{"startedOn":"2027-01-01","lessons":{}}' WHERE key = 'active'`);
    await at("2027-01-04T20:00:00Z");
    delete env.EODHD_API_KEY;
    await at("2027-01-05T20:00:00Z");
    expect(calls).toHaveLength(0);
  });
  it("montre un titre du catalogue, et refuse les autres", async () => {
    const get = (asset: string) => createApp(undefined, request).request(`http://localhost/api/prices/${asset}`, {}, env);
    vi.useFakeTimers({ now: new Date("2027-01-06T10:00:00Z"), toFake: ["Date"] });
    try {
      expect(await (await get("AI")).json()).toEqual([["2027-01-04", 100], ["2027-01-05", 95]]);
      await get("AI");
      expect(calls).toHaveLength(1);
      expect((await get("INCONNU")).status).toBe(404);
      status = 402;
      expect((await get("MC")).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("signaux de la simulation", () => {
  const signals = async () => ((await (await createApp().request("http://localhost/api/advice", {}, env)).json()) as AdviceBundle).signals.filter((s) => ["ordre", "cloture", "cours"].includes(s.kind));
  beforeEach(() => vi.useFakeTimers({ now: new Date("2027-01-06T10:00:00Z"), toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("annonce l'achat puis la sortie, une seule fois chacun", async () => {
    bars.AI = [flat("2027-01-04", 100)];
    await save("order:a", order("a"));
    await at("2027-01-04T20:00:00Z");
    expect(await signals()).toMatchObject([{ key: "ordre:a", day: "2027-01-04", data: { name: "Air Liquide", price: 100, exit: 90 } }]);
    // La séance ouvre sous le cours de sortie.
    bars.AI.push({ date: "2027-01-05", open: 85, high: 89, low: 84, close: 88 });
    await at("2027-01-05T20:00:00Z");
    await at("2027-01-05T20:30:00Z");
    expect(await signals()).toMatchObject([{ key: "cloture:a", day: "2027-01-05", data: { by: "sortie", price: 85, result: -77, below: 1 } }, { key: "ordre:a" }]);
  });
  it("demande un geste quand la clé est refusée, puis le classe quand les cours reviennent", async () => {
    status = 401;
    await at("2027-01-04T20:00:00Z");
    expect(await signals()).toMatchObject([{ key: "cours:aucun:clé", urgency: "action", readAt: null }]);
    status = 200;
    await at("2027-01-05T20:00:00Z");
    const [s] = await signals();
    expect(s!.readAt).not.toBeNull();
  });
  it("laisse passer une panne d'un jour sans déranger", async () => {
    await at("2027-01-04T20:00:00Z");
    status = 500;
    await at("2027-01-05T20:00:00Z");
    expect(await signals()).toEqual([]);
  });
});

describe("titres réellement détenus", () => {
  const ISIN = "IE00B4L5Y983";
  const buy = (id: string, asset: string, date = "2027-01-04", accountId = "pea") =>
    sync(env.DB, { cursor: 0, documents: [], events: [{ id, type: "buy", date, recordedAt: `${date}T10:00:00.000Z`, deviceId: "d", payload: { accountId, currency: "EUR", rate: "1", asset: { id: asset, name: "Mon fonds" }, quantity: "10", price: "90", fees: "0" } }] }, new Date("2027-01-04T10:00:00Z"));
  const market = async () => ((await (await createApp().request("http://localhost/api/advice", {}, env)).json()) as AdviceBundle).market;
  beforeEach(async () => {
    base.sqlite.exec("DELETE FROM documents");
    await save("account:pea", { id: "pea", name: "PEA", envelope: "PEA", pocket: "long" });
  });

  it("lit un titre du catalogue sans recherche, même sans simulation", async () => {
    await buy("a", "FR0000120073");
    await at("2027-01-05T20:00:00Z");
    await at("2027-01-05T20:30:00Z");
    expect(searches).toEqual([]);
    expect(calls.map((c) => c.asset)).toEqual(["AI"]);
    expect(await market()).toMatchObject({ held: { FR0000120073: [["2027-01-04", 100], ["2027-01-05", 95]] }, highs: { FR0000120073: ["2027-01-04", 100] }, unpriced: [], closes: {} });
  });
  it("cherche les autres par code ISIN, une seule fois, à Paris de préférence", async () => {
    found[ISIN] = [
      { Code: "IWDA", Exchange: "LSE", ISIN, Currency: "USD", isPrimary: true },
      { Code: "EUNL", Exchange: "XETRA", ISIN, Currency: "EUR", isPrimary: false },
    ];
    bars["EUNL.XETRA"] = [flat("2027-01-04", 91), flat("2027-01-05", 92)];
    await buy("a", ISIN);
    await at("2027-01-05T20:00:00Z");
    await at("2027-01-05T20:30:00Z");
    expect(searches).toEqual([ISIN]);
    expect(calls.map((c) => c.asset)).toEqual(["EUNL.XETRA"]);
    expect((await market()).held).toEqual({ [ISIN]: [["2027-01-04", 91], ["2027-01-05", 92]] });
  });
  it("laisse au prix d'achat un titre sans cotation en euros, ou sans code ISIN", async () => {
    found[ISIN] = [{ Code: "IWDA", Exchange: "LSE", ISIN, Currency: "USD", isPrimary: true }, { Code: "FAUX", Exchange: "PA", ISIN: "FR0000000000", Currency: "EUR" }];
    await buy("a", ISIN);
    await buy("b", "MON FONDS");
    await at("2027-01-05T20:00:00Z");
    await at("2027-01-06T20:00:00Z");
    expect(searches).toEqual([ISIN]);
    expect(calls).toEqual([]);
    expect(await market()).toMatchObject({ held: {}, unpriced: [ISIN, "MON FONDS"] });
  });
  it("lit le cours du fonds choisi avant le premier achat", async () => {
    found[ISIN] = [{ Code: "EUNL", Exchange: "XETRA", ISIN, Currency: "EUR", isPrimary: true }];
    bars["EUNL.XETRA"] = [flat("2027-01-04", 91), flat("2027-01-05", 92)];
    await save("parcours", { way: "deleguee", fund: "Profil équilibré" });
    await at("2027-01-05T20:00:00Z");
    expect(searches).toEqual([]);
    base.sqlite.exec("DELETE FROM documents WHERE key = 'parcours'");
    await save("parcours", { way: "libre", fund: ISIN });
    await at("2027-01-05T20:30:00Z");
    expect(searches).toEqual([ISIN]);
    expect((await market()).held![ISIN]!.at(-1)).toEqual(["2027-01-05", 92]);
  });
  it("passe avant la simulation, dans la même limite, et ignore un compte non suivi", async () => {
    await save("active", { startedOn: "2027-01-01", lessons: {}, simulationOn: "2027-01-04" });
    await save("account:vieux", { id: "vieux", name: "CTO", envelope: "Compte-titres", pocket: "long", hidden: true });
    await buy("a", "FR0000120073");
    await buy("b", "FR0000121014", "2027-01-04", "vieux");
    await at("2027-01-05T20:00:00Z");
    expect(calls.map((c) => c.asset)).toEqual(["AI", REFERENCE]);
  });
  it("ne garde ni la clé ni le titre dans les journaux quand la recherche échoue, et ne s'acharne pas", async () => {
    status = 500;
    await buy("a", ISIN);
    for (let h = 0; h < 6; h++) await at(new Date(Date.parse("2027-01-05T20:00:00Z") + h * 1_800_000).toISOString());
    expect(searches).toEqual([ISIN]);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("un titre");
    expect(logged).not.toMatch(new RegExp(`cle-secrete|${ISIN}`));
  });
});
