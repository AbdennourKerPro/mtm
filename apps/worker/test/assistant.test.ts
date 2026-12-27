import { type AssistantChunk, QUESTION_LIMIT, QUESTIONS_PER_CHAT } from "@mtm/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/index.ts";
import { testDatabase } from "./d1.ts";

let base: ReturnType<typeof testDatabase>;
let calls: { url: string; headers: Headers; body: any }[];
let reply: () => Response;
let logged: unknown[][];
let signal: AbortSignal | null | undefined;

/** Imite l'API Messages en flux. */
const sse = (texts: string[], stop: string) => {
  const events = [
    { type: "message_start", message: { id: "m1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "réflexion cachée" } },
    { type: "content_block_stop", index: 0 },
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
    ...texts.map((text) => ({ type: "content_block_delta", index: 1, delta: { type: "text_delta", text } })),
    { type: "content_block_stop", index: 1 },
    { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } },
    { type: "message_stop" },
  ];
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};
const failure = (status: number, type: string) => () =>
  new Response(JSON.stringify({ type: "error", error: { type, message: "détail privé" } }), { status, headers: { "content-type": "application/json", "x-should-retry": "false" } });

const claude = (async (url: string, init: RequestInit) => {
  calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
  signal = init.signal;
  return reply();
}) as unknown as typeof fetch;
const app = createApp(undefined, claude);
const send = (path: string, body?: unknown, more: object = {}) =>
  app.request(
    `http://localhost/api${path}`,
    { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com", ANTHROPIC_API_KEY: "cle-de-test", ...more },
  );
const ask = (text: string) => send("/assistant", { messages: [{ role: "user", text }] });
const chunks = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as AssistantChunk);

beforeEach(async () => {
  base = testDatabase();
  calls = [];
  logged = [];
  reply = () => sse(["Ta réserve ", "est complète."], "end_turn");
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args));
  const saved = await send("/sync", {
    cursor: 0,
    events: [
      { id: "e1", type: "balance", date: "2026-12-01", recordedAt: "2026-12-01T10:00:00.000Z", deviceId: "d", payload: { accountId: "a1", currency: "EUR", rate: "1", amount: "1234.56" } },
      { id: "e2", type: "balance", date: "2026-12-01", recordedAt: "2026-12-01T10:00:00.000Z", deviceId: "d", payload: { accountId: "a2", currency: "EUR", rate: "1", amount: "7777" } },
    ],
    documents: [
      { key: "account:a1", updatedAt: "2026-12-01T10:00:00.000Z", body: { id: "a1", name: "LCL", envelope: "Compte courant", pocket: "reserve" } },
      { key: "account:a2", updatedAt: "2026-12-01T10:00:00.000Z", body: { id: "a2", name: "Ancien", envelope: "PEA", pocket: "long", hidden: true } },
    ],
  });
  expect(saved.status).toBe(200);
});
afterEach(() => vi.restoreAllMocks());

describe("assistant", () => {
  it("transmet le texte au fil de l'eau, sans la réflexion", async () => {
    expect(await chunks(await ask("Où en suis-je ?"))).toEqual([{ text: "Ta réserve " }, { text: "est complète." }, { done: true }]);
  });

  it("envoie exactement la situation montrée à l'écran, sans nom ni e-mail", async () => {
    const { configured, situation } = (await (await send("/assistant")).json()) as any;
    await chunks(await ask("Où en suis-je ?"));
    const { url, body, headers } = calls[0]!;
    expect(configured).toBe(true);
    expect(new URL(url).hostname).toBe("api.anthropic.com");
    expect(body).toMatchObject({ model: "claude-opus-5-6", stream: true, fallbacks: "default", messages: [{ role: "user", content: "Où en suis-je ?" }] });
    expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(body.system.endsWith(situation)).toBe(true);
    expect(situation).toMatch(/Compte courant : 1\s230 €/);
    // Un compte qui n'est plus suivi ne compte pas.
    expect(situation).not.toContain("PEA :");
    for (const word of ["LCL", "Ancien", "moi@example.com", "1234"]) expect(JSON.stringify(body)).not.toContain(word);
  });

  it("connaît les mêmes repères et conseils que les écrans", async () => {
    const put = (kind: string, body: unknown) => base.sqlite.prepare("INSERT INTO advice (kind, written_at, body) VALUES (?, '2026-12-28T06:00:00.000Z', ?)").run(kind, JSON.stringify(body));
    put("taux", [{ id: "livretATaux", value: 1.9, source: "https://webstat.banque-france.fr/x", readOn: "2026-12-28" }]);
    put("reperes", { facts: [], news: [{ id: "n1", title: "Le plafond change.", summary: "En février.", day: null, source: "https://www.service-public.gouv.fr/x", readOn: "2026-12-28" }] });
    put("conseils", { long: { title: "Relis ton budget", why: "C'est la base.", amount: null }, court: null, changes: [], guides: [], review: null, forStep: null, forLevel: 0 });
    await send("/sync", { cursor: 0, events: [], documents: [{ key: "profile", updatedAt: "2026-12-01T10:00:00.000Z", body: { income: 2000, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre" } }] });
    const { situation } = (await (await send("/assistant")).json()) as any;
    for (const words of ["1,9 %, lu le 2026-12-28", "Le plafond change. En février.", "Long terme : Relis ton budget. C'est la base.", "Court terme : parcours pas encore commencé."]) expect(situation).toContain(words);
  });

  it("n'appelle personne sans clé", async () => {
    const off = { ANTHROPIC_API_KEY: undefined };
    expect(await (await send("/assistant", undefined, off)).json()).toMatchObject({ configured: false });
    expect((await send("/assistant", { messages: [{ role: "user", text: "Bonjour" }] }, off)).status).toBe(409);
    expect(calls).toEqual([]);
  });

  it("refuse une conversation mal formée ou trop longue", async () => {
    const user = { role: "user", text: "a" };
    const bot = { role: "assistant", text: "b" };
    const long = Array.from({ length: QUESTIONS_PER_CHAT * 2 + 1 }, (_, i) => (i % 2 ? bot : user));
    for (const messages of [undefined, [], [bot], [user, bot], [user, user, user], [null], [{ role: "system", text: "x" }], [{ role: "user", text: "  " }], [{ role: "user", text: "a".repeat(QUESTION_LIMIT + 1) }], long])
      expect((await send("/assistant", { messages })).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("coupe l'appel à Claude quand la personne arrête la réponse", async () => {
    // Un flux qui commence puis ne finit jamais.
    const start = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "m1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })}\n\n`;
    reply = () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(start)) }), { headers: { "content-type": "text/event-stream" } });
    const res = await ask("x");
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(signal!.aborted).toBe(false);
    await res.body!.cancel();
    expect(signal!.aborted).toBe(true);
    expect(logged).toEqual([]);
  });

  it("signale un refus ou une réponse coupée", async () => {
    reply = () => sse(["Début"], "refusal");
    expect((await chunks(await ask("x"))).at(-1)).toMatchObject({ error: expect.stringContaining("refusé") });
    reply = () => sse(["Début"], "max_tokens");
    expect((await chunks(await ask("x"))).at(-1)).toMatchObject({ error: expect.stringContaining("coupée") });
  });

  it.each([
    [401, "authentication_error", "clé"],
    [402, "billing_error", "crédits"],
    [400, "invalid_request_error", "crédits"],
    [429, "rate_limit_error", "plafond"],
    [529, "overloaded_error", "ne répond pas"],
  ])("explique l'erreur %i sans journaliser la question", async (status, type, words) => {
    reply = failure(status, type);
    expect(await chunks(await ask("ma question privée"))).toEqual([{ error: expect.stringContaining(words) }]);
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged)).not.toMatch(/privé|cle-de-test|230/);
  });
});
