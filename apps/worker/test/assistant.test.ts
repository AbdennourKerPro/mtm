import { readdirSync, readFileSync } from "node:fs";
import { type AssistantChunk, MANUAL, QUESTION_LIMIT, QUESTIONS_PER_CHAT } from "@mtm/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/index.ts";
import { testDatabase } from "./d1.ts";

let base: ReturnType<typeof testDatabase>;
let calls: { url: string; headers: Headers; body: any }[];
let reply: () => Response;
let logged: unknown[][];
let signal: AbortSignal | null | undefined;

/** Imite l'API Messages en flux, avec au besoin une demande de calcul à la fin. */
const sse = (texts: string[], stop: string, tool?: unknown) => {
  const events = [
    { type: "message_start", message: { id: "m1", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "réflexion cachée" } },
    { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "sceau" } },
    { type: "content_block_stop", index: 0 },
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
    ...texts.map((text) => ({ type: "content_block_delta", index: 1, delta: { type: "text_delta", text } })),
    { type: "content_block_stop", index: 1 },
    ...(tool === undefined
      ? []
      : [
          { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "t1", name: "simuler", input: {} } },
          { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: JSON.stringify(tool) } },
          { type: "content_block_stop", index: 2 },
        ]),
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
    expect(await chunks(await ask("Où en suis-je ?"))).toEqual([{ text: "Ta réserve " }, { text: "est complète." }, { done: true, cost: expect.closeTo((2 + 5 * 10) / 1e6) }]);
  });

  it("envoie exactement la situation montrée à l'écran, sans nom ni e-mail", async () => {
    const { configured, situation } = (await (await send("/assistant")).json()) as any;
    await chunks(await ask("Où en suis-je ?"));
    const { url, body, headers } = calls[0]!;
    expect(configured).toBe(true);
    expect(new URL(url).hostname).toBe("api.anthropic.com");
    expect(body).toMatchObject({ model: "claude-sonnet-5-6", stream: true, fallbacks: "default", messages: [{ role: "user", content: "Où en suis-je ?" }] });
    expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(body.system).toHaveLength(2);
    expect(body.system[1].text.endsWith(situation)).toBe(true);
    expect(situation).toMatch(/Compte courant : 1\s230 €/);
    // Un compte qui n'est plus suivi ne compte pas.
    expect(situation).not.toContain("PEA :");
    // « LCL » figure dans les textes publics. Ce qui parle de la personne ne dit pas que c'est sa banque.
    expect(JSON.stringify([body.system[1], body.messages])).not.toContain("LCL");
    for (const word of ["Ancien", "moi@example.com", "1234"]) expect(JSON.stringify(body)).not.toContain(word);
  });

  it("connaît les mêmes repères et conseils que les écrans", async () => {
    const put = (kind: string, body: unknown) => base.sqlite.prepare("INSERT INTO advice (kind, written_at, body) VALUES (?, '2026-12-28T06:00:00.000Z', ?)").run(kind, JSON.stringify(body));
    put("taux", [{ id: "livretATaux", value: 1.9, source: "https://webstat.banque-france.fr/x", readOn: "2026-12-28" }]);
    put("reperes", { facts: [], news: [{ id: "n1", title: "Le plafond change.", summary: "En février.", day: null, source: "https://www.service-public.gouv.fr/x", readOn: "2026-12-28" }] });
    put("conseils", { court: null, changes: [], gestures: [{ id: "droit", why: "C'est la base.", how: ["Prends ton avis d'imposition."], watch: null }], review: null, forLevel: 0 });
    await send("/sync", { cursor: 0, events: [], documents: [{ key: "profile", updatedAt: "2026-12-01T10:00:00.000Z", body: { income: 2000, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre" } }] });
    const { situation } = (await (await send("/assistant")).json()) as any;
    for (const words of ["1,9 %, lu le 2026-12-28", "Le plafond change. En février.", "« Vérifie si tu as droit au LEP » [[/long-terme/geste/droit]]", "rédigé par Claude : C'est la base. Prends ton avis d'imposition.", "Court terme : parcours pas encore commencé."]) expect(situation).toContain(words);
  });

  const describeMe = (more = {}) =>
    send("/sync", { cursor: 0, events: [], documents: [{ key: "profile", updatedAt: "2026-12-01T10:00:00.000Z", body: { income: 2000, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", ...more } }] });

  it("connaît le site, dans un texte commun gardé en cache et sans rien de personnel", async () => {
    await chunks(await ask("Où changer mes revenus ?"));
    await describeMe();
    await chunks(await ask("Et maintenant ?"));
    const [first, second] = calls.map((c) => c.body.system[0]);
    expect(first.cache_control).toEqual({ type: "ephemeral" });
    expect(calls[0]!.body.cache_control).toEqual({ type: "ephemeral" });
    for (const words of ["Modifier ma situation", "LEXIQUE", "Leçon 8", "COMPARATIF DES PLATEFORMES"]) expect(first.text).toContain(words);
    // Le même texte quelle que soit la situation : sinon le cache ne servirait jamais.
    expect(second.text).toBe(first.text);
  });

  it("reçoit la projection, le carnet et l'écran d'où vient la question", async () => {
    await describeMe();
    base.sqlite.prepare("INSERT INTO signals (key, kind, day, urgency, verified, data, silent, created_at) VALUES ('accord:LCL:x:3', 'accord', ?, 'action', 0, ?, 0, '2026-12-28T06:00:00.000Z')").run(new Date().toISOString().slice(0, 10), JSON.stringify({ bank: "LCL", until: "2026-12-31", left: 3 }));
    const { situation } = (await (await send("/assistant")).json()) as any;
    expect(situation).toContain("Projection de MTM, en mettant 500 €");
    expect(situation).toContain("Ton accord avec une de tes banques se termine");
    // Dans le tri public des plateformes, « LCL » ne dit pas que c'est sa banque. Le carnet, lui, ne la nomme pas.
    expect(situation.slice(situation.indexOf("Carnet de route"))).not.toContain("LCL");
    await chunks(await send("/assistant", { messages: [{ role: "user", text: "C'est quoi ce chiffre ?", from: "/comptes" }] }));
    expect(calls[0]!.body.messages[0].content).toBe("Écran ouvert : Comptes.\n\nC'est quoi ce chiffre ?");
    expect((await send("/assistant", { messages: [{ role: "user", text: "x", from: "/admin" }] })).status).toBe(400);
  });

  it("connaît la plateforme et le fonds choisis, quand une question est posée", async () => {
    await describeMe({ taxIncome: 60000, taxParts: 1 });
    await send("/sync", { cursor: 0, events: [], documents: [{ key: "parcours", updatedAt: "2026-12-01T10:00:00.000Z", body: { done: [], way: "libre", platform: "fortuneo", fund: "FR001400U5Q4", day: 5, fall: "Je garde tout." } }] });
    await chunks(await ask("Comment ouvrir mon PEA ?"));
    const [site, person] = calls[0]!.body.system.map((b: { text: string }) => b.text);
    expect(person).toContain("Plateforme : Fortuneo.");
    expect(person).toContain("FR001400U5Q4");
    expect(site).toContain("- Fortuneo, ouverture :");
    expect(JSON.stringify(calls[0]!.body)).not.toContain("Je garde tout");
  });

  it("sait quelle étape est de côté, et part du geste suivant", async () => {
    await describeMe();
    await send("/sync", { cursor: 0, events: [], documents: [{ key: "parcours", updatedAt: "2026-12-01T10:00:00.000Z", body: { done: [], aside: { lep: null } } }] });
    const { situation } = (await (await send("/assistant")).json()) as any;
    expect(situation).toContain("vérifier si on y a droit : mise de côté par la personne pour l'instant");
    expect(situation).toContain("LEP (sans date de retour)");
    expect(situation).toContain("[[/long-terme/geste/ranger]]");
  });

  it("calcule un « et si », le montre, et renvoie la réflexion inchangée", async () => {
    await describeMe();
    const replies = [sse(["Je calcule."], "tool_use", { versement_mensuel: 300 }), sse(["Voilà."], "end_turn")];
    reply = () => replies.shift()!;
    const out = await chunks(await ask("Et si je mets 300 € ?"));
    expect(out).toMatchObject([{ text: "Je calcule." }, { calculation: expect.stringContaining("Mis de côté chaque mois : 300 €, contre 500 €") }, { text: "\n\nVoilà." }, { done: true }]);
    const [question, assistant, result] = calls[1]!.body.messages;
    expect(question).toEqual(calls[0]!.body.messages[0]);
    expect(assistant.content).toMatchObject([{ type: "thinking", signature: "sceau" }, { type: "text", text: "Je calcule." }, { type: "tool_use", id: "t1", input: { versement_mensuel: 300 } }]);
    // Ce qui est montré est exactement ce qui part.
    expect(result.content).toEqual([{ type: "tool_result", tool_use_id: "t1", content: (out[1] as { calculation: string }).calculation }]);
    expect(calls[1]!.body.system).toEqual(calls[0]!.body.system);
  });

  it("explique à Claude une demande impossible, et s'arrête s'il insiste", async () => {
    reply = () => sse([], "tool_use", { versement_mensuel: 300 });
    const out = await chunks(await ask("Et si ?"));
    expect(calls[1]!.body.messages.at(-1).content[0]).toMatchObject({ is_error: true, content: expect.stringContaining("pas encore décrit sa situation") });
    expect(out).toEqual([{ error: expect.stringContaining("trop de calculs"), cost: expect.any(Number) }]);
    expect(calls).toHaveLength(5);
    await describeMe();
    calls = [];
    const replies = [sse([], "tool_use", { salaire: 1 }), sse(["Bon."], "end_turn")];
    reply = () => replies.shift()!;
    expect(await chunks(await ask("Et si ?"))).toMatchObject([{ text: "Bon." }, { done: true }]);
    expect(calls[1]!.body.messages.at(-1).content[0]).toMatchObject({ is_error: true, content: "Champ inconnu : salaire." });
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
    const start = `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "m1", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })}\n\n`;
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

it("ne cite à l'assistant que des boutons et des titres qui existent", () => {
  const sources = [new URL("../../web/src/", import.meta.url), new URL("../../../packages/core/src/", import.meta.url)]
    .flatMap((dir) => readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && f !== "manual.ts").map((f) => readFileSync(new URL(f, dir), "utf8")))
    .join("\n");
  const quoted = [...MANUAL.matchAll(/« (.+?) »/g)].map((m) => m[1]!);
  expect(quoted.length).toBeGreaterThan(40);
  expect(quoted.filter((label) => !sources.includes(label))).toEqual([]);
});
