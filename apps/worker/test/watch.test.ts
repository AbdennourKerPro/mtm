import type { AdviceBundle } from "@mtm/core";
import { decodeJwt, importJWK, jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Env } from "../src/index.ts";
import { encrypt, fromBase64Url, toBase64Url } from "../src/push.ts";
import { tick } from "../src/schedule.ts";
import { sync } from "../src/sync.ts";
import { testDatabase } from "./d1.ts";

const EC = { name: "ECDH", namedCurve: "P-256" };
/** Exemple de la norme RFC 8291, section 5. */
const RFC = {
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  own: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  secret: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

describe("chiffrement des notifications", () => {
  it("reproduit l'exemple de la norme, octet pour octet", async () => {
    const own = fromBase64Url(RFC.own);
    const jwk = { kty: "EC", crv: "P-256", x: toBase64Url(own.slice(1, 33)), y: toBase64Url(own.slice(33)) };
    const pair = {
      privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: RFC.secret }, EC, true, ["deriveBits"]),
      publicKey: await crypto.subtle.importKey("jwk", jwk, EC, true, []),
    };
    const body = await encrypt("When I grow up, I want to be a watermelon", RFC, { pair: pair as never, salt: fromBase64Url(RFC.salt) });
    expect(toBase64Url(body)).toBe(RFC.body);
  });
});

const ENDPOINT = "https://push.example/abc";
let base: ReturnType<typeof testDatabase>;
let env: Env;
let sent: { url: string; headers: Record<string, string>; body: Uint8Array }[];
let status: number;
const request = (async (url: string, init?: RequestInit) => {
  if (!String(url).startsWith("https://push.example/")) return new Response("", { status: 503 });
  sent.push({ url: String(url), headers: init!.headers as Record<string, string>, body: init!.body as Uint8Array });
  return new Response(null, { status });
}) as unknown as typeof fetch;

/** 10 h à Paris, puis n jours plus tard. */
const at = (day: number, hour = 9) => new Date(Date.UTC(2026, 11, 28 + day, hour));
const run = (day: number, hour?: number) => {
  vi.setSystemTime(at(day, hour));
  return tick(env, new Date(), request);
};
const app = createApp(undefined, request);
const call = (path: string, body?: unknown) =>
  app.request(`http://localhost/api${path}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
const signals = async () => ((await (await call("/advice")).json()) as AdviceBundle).signals;
let count = 0;
const balance = (accountId: string, amount: string, deviceId = "banque") =>
  sync(env.DB, { cursor: 0, documents: [], events: [{ id: `b${count++}`, type: "balance", date: new Date().toISOString().slice(0, 10), recordedAt: new Date().toISOString(), deviceId, payload: { accountId, currency: "EUR", rate: "1", amount } }] as never }, new Date());
const save = (key: string, body: unknown) => sync(env.DB, { cursor: 0, events: [], documents: [{ key, updatedAt: new Date().toISOString(), body }] }, new Date());
const subscribe = () => call("/push/subscribe", { endpoint: ENDPOINT, keys: { p256dh: RFC.p256dh, auth: RFC.auth } });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: at(0) });
  vi.spyOn(console, "error").mockImplementation(() => {});
  base = testDatabase();
  env = { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com" };
  sent = [];
  status = 201;
  await save("profile", { income: 2000, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 });
  await save("account:c", { id: "c", name: "Courant", envelope: "Compte courant", pocket: "reserve" });
  await save("account:a", { id: "a", name: "Livret", envelope: "Livret A", pocket: "reserve" });
  await balance("c", "2600");
  await balance("a", "1200");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("veille", () => {
  it("ne réveille personne au premier passage, et n'invente pas la date d'une étape déjà franchie", async () => {
    await subscribe();
    sent = [];
    await run(0);
    await run(0, 10);
    expect(sent).toEqual([]);
    expect((await signals()).map((s) => s.key)).toEqual(["dort:2026-12"]);
  });

  it("prévient une seule fois, sans montant, puis garde la trace dans le carnet", async () => {
    await run(0);
    await subscribe();
    sent = [];
    await balance("a", "2400");
    await run(1);
    await run(1, 10);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.headers).toMatchObject({ TTL: "86400", Urgency: "normal", "Content-Encoding": "aes128gcm" });
    expect((await signals()).map((s) => [s.key, s.day, s.verified])).toEqual([["reserve:50", "2026-12-29", true], ["dort:2026-12", "2026-12-28", true]]);
    await run(2);
    expect(sent).toHaveLength(1);
  });

  it("signe chaque envoi avec sa propre clé, pour le bon service, sans l'adresse de la personne", async () => {
    await subscribe();
    const [, token, key] = sent[0]!.headers.Authorization!.match(/^vapid t=(.+), k=(.+)$/)!;
    expect(key).toBe(((await (await call("/push/key")).json()) as { key: string }).key);
    const raw = fromBase64Url(key!);
    const jwk = await importJWK({ kty: "EC", crv: "P-256", x: toBase64Url(raw.slice(1, 33)), y: toBase64Url(raw.slice(33)) }, "ES256");
    await jwtVerify(token!, jwk, { audience: "https://push.example", currentDate: new Date() });
    expect(decodeJwt(token!).sub).toBe("https://mtm.abdennour.tech");
    expect(JSON.stringify(await (await call("/push/key")).json())).not.toContain('"d"');
  });

  it("se tait la nuit, après lecture, et quand ce type est coupé", async () => {
    await run(0);
    await subscribe();
    sent = [];
    await balance("a", "2400");
    await run(1, 21);
    expect(sent).toEqual([]);
    await call("/signals/read", { keys: ["reserve:50"] });
    await run(2);
    expect(sent).toEqual([]);
    await save("notifications", { muted: ["plan"], from: "21:00", to: "08:00", amounts: false });
    await balance("a", "3500");
    await run(3);
    expect(sent).toEqual([]);
    expect((await signals()).map((s) => s.key)).toContain("reserve:75");
  });

  it("range un geste devenu inutile", async () => {
    await run(0);
    expect((await signals())[0]!.readAt).toBeNull();
    await balance("c", "900");
    await run(1);
    expect((await signals()).find((s) => s.key === "dort:2026-12")!.readAt).not.toBeNull();
  });

  it("réessaie après une panne, et oublie un appareil disparu", async () => {
    await run(0);
    await subscribe();
    sent = [];
    await balance("a", "2400");
    status = 500;
    await run(1);
    status = 201;
    await run(1, 10);
    expect(sent).toHaveLength(2);
    status = 410;
    await balance("a", "3500");
    await run(2);
    expect(base.sqlite.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").get()).toEqual({ n: 0 });
  });

  it("refuse un abonnement ou une liste mal formés", async () => {
    expect((await call("/push/subscribe", { endpoint: "http://push.example/a", keys: { p256dh: RFC.p256dh, auth: RFC.auth } })).status).toBe(400);
    expect((await call("/push/subscribe", { endpoint: ENDPOINT, keys: { p256dh: "abc", auth: RFC.auth } })).status).toBe(400);
    expect((await call("/signals/read", { keys: "tout" })).status).toBe(400);
    status = 403;
    expect((await subscribe()).status).toBe(502);
    expect((await call("/push/unsubscribe", { endpoint: ENDPOINT })).status).toBe(200);
  });
});
