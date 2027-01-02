import type { AdviceBundle } from "@mtm/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Env } from "../src/index.ts";
import { tick } from "../src/schedule.ts";
import { sync } from "../src/sync.ts";
import { testDatabase } from "./d1.ts";

const PAGE = "https://www.service-public.gouv.fr/particuliers/vosdroits/F2365";
const profile = { income: 2000, expenses: 1500, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 21_987, taxParts: 1 };
const landmarks = {
  facts: [
    { id: "peaPlafond", value: 150_000, source: PAGE },
    { id: "pfu", value: 30, source: "https://www.service-public.gouv.fr/jamais-lue" },
    { id: "livretAPlafond", value: 90_000, source: PAGE },
  ],
  news: [
    { title: "Le taux du Livret A sera révisé", summary: "Le nouveau taux sera annoncé en janvier.", day: "2027-02-01", source: `${PAGE}/` },
    { title: "Sans source", summary: "Rien ne le prouve.", day: null, source: "https://blog.example.com/x" },
  ],
};
const advice = {
  court: { title: "Garde {montant} pour plus tard", why: "Ta réserve n'est pas complète.", amount: "cushionPayment" },
  changes: [
    { news: "2026-12-28-1", forYou: "Une partie de ta réserve y est." },
    { news: "inconnue", forYou: "Rien." },
  ],
  gestures: [{ id: "virement", why: "Ta réserve n'est pas complète.", how: ["Programme un virement."], watch: null }],
  review: null,
};

type Params = { model: string; messages: { role: string; content: unknown }[]; tools?: { allowed_domains: string[] }[]; system: string };
/** Un faux service de lots : chaque demande reçoit la réponse préparée pour elle. */
class Claude {
  sent: Params[] = [];
  /** Le relevé mensuel des tarifs suit son propre rythme : compté à part. */
  compared: Params[] = [];
  replyCompared: () => unknown = () => this.wrote("{");
  /** Celui des démarches aussi. */
  procedures: Params[] = [];
  replyProcedures: () => unknown = () => this.wrote("{");
  deleted = 0;
  status = 200;
  pending = false;
  reply: (p: Params, n: number) => unknown = (p) => (p.tools ? this.searched(landmarks) : this.wrote(advice));
  private results = new Map<string, unknown>();
  wrote = (v: unknown, stop_reason = "end_turn") => this.message([{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v) }], stop_reason);
  searched = (v: unknown) =>
    this.message([
      { type: "text", text: "Je cherche." },
      { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: PAGE, title: "Livret A" }, { type: "web_search_result", url: "https://blog.example.com/x", title: "Blog" }] },
      { type: "text", text: JSON.stringify(v) },
    ]);
  message = (content: unknown[], stop_reason = "end_turn") => ({
    type: "succeeded",
    message: { id: "m", type: "message", role: "assistant", content, stop_reason, usage: { input_tokens: 100, output_tokens: 20, server_tool_use: { web_search_requests: 1 } } },
  });
  fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.includes("api.anthropic.com")) return new Response("", { status: 503 });
    if (this.status !== 200) return Response.json({ type: "error", error: { type: "authentication_error", message: "non" } }, { status: this.status });
    const id = url.match(/batches\/(b\d+)/)?.[1];
    if (init?.method?.toUpperCase() === "POST") {
      const { requests } = JSON.parse(String(init.body)) as { requests: { custom_id: string; params: Params }[] };
      const [r] = requests;
      const prices = r!.params.system.includes("tarifs publics en vigueur");
      const how = r!.params.system.includes("relever les démarches");
      const list = prices ? this.compared : how ? this.procedures : this.sent;
      list.push(r!.params);
      const next = `b${prices ? 9 : how ? 8 : 1}${list.length}`;
      this.results.set(next, { custom_id: r!.custom_id, result: prices ? this.replyCompared() : how ? this.replyProcedures() : this.reply(r!.params, this.sent.length) });
      return Response.json({ id: next, type: "message_batch", processing_status: "in_progress" });
    }
    if (init?.method?.toUpperCase() === "DELETE") return (this.deleted += /^b[89]/.test(id!) ? 0 : 1), Response.json({ id, type: "message_batch_deleted" });
    if (url.includes("/results")) return new Response(`${JSON.stringify(this.results.get(id!))}\n`);
    return Response.json({ id, type: "message_batch", processing_status: this.pending ? "in_progress" : "ended", results_url: `https://api.anthropic.com/v1/messages/batches/${id}/results` });
  }) as unknown as typeof fetch;
}

let base: ReturnType<typeof testDatabase>;
let env: Env;
let claude: Claude;
const MONDAY = Date.parse("2026-12-28T06:00:00Z");
const at = (halfHours: number) => new Date(MONDAY + halfHours * 30 * 60_000);
const run = (halfHours: number) => tick(env, at(halfHours), claude.fetch);
const bundle = async () => (await (await createApp().request("http://localhost/api/advice", {}, env)).json()) as AdviceBundle;
const save = (key: string, body: unknown, when = at(0)) => sync(env.DB, { cursor: 0, events: [], documents: [{ key, updatedAt: when.toISOString(), body }] }, when);

beforeEach(async () => {
  base = testDatabase();
  env = { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com", ANTHROPIC_API_KEY: "cle-de-test" };
  claude = new Claude();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await save("profile", profile);
  await save("account:lep", { id: "lep", name: "LEP chez Banque Secrète", envelope: "LEP", pocket: "reserve" });
});
afterEach(() => vi.restoreAllMocks());

describe("conseils rédigés à l'avance", () => {
  it("relève les repères, puis rédige les conseils, sur plusieurs passages", async () => {
    await run(0);
    expect(claude.sent).toHaveLength(1);
    await run(1);
    expect(claude.sent).toHaveLength(2);
    await run(2);
    await run(3);
    expect(claude.sent).toHaveLength(2);
    expect(claude.deleted).toBe(2);
    const b = await bundle();
    expect(b.advice).toMatchObject({ court: advice.court, forLevel: 0, gestures: advice.gestures });
    expect(b.advice!.changes).toEqual([{ forYou: "Une partie de ta réserve y est.", news: expect.objectContaining({ title: "Le taux du Livret A sera révisé" }) }]);
    expect(b.jobs.slice(0, 2).map((j) => j.state)).toEqual(["fait", "fait"]);
    expect(b.jobs[0]!.usage).toEqual({ input: 100, output: 20, searches: 1 });
  });
  it("écarte une page jamais lue, un domaine non autorisé et une valeur invraisemblable", async () => {
    await run(0);
    await run(1);
    const b = await bundle();
    expect(b.facts.map((f) => f.id)).toEqual(["peaPlafond"]);
    expect(b.news.map((n) => n.title)).toEqual(["Le taux du Livret A sera révisé"]);
  });
  it("n'envoie rien de personnel à la recherche, ni nom, ni banque, ni revenu fiscal aux conseils", async () => {
    await run(0);
    await run(1);
    const [search, write] = claude.sent;
    expect(search!.messages).toEqual([{ role: "user", content: "Nous sommes le 2026-12-28. Relève les repères et les nouveautés." }]);
    expect(search!.tools![0]!.allowed_domains).toContain("service-public.gouv.fr");
    expect(write!.tools).toBeUndefined();
    const text = JSON.stringify(write);
    for (const secret of ["Banque Secrète", "21987", "21 987", "21\u202f987", "example.com"]) expect(text).not.toContain(secret);
    await run(2);
    expect((await bundle()).sent).toBe(write!.messages[0]!.content);
  });
  it("réécrit les conseils quand la situation change, une fois par jour au plus, puis chaque semaine", async () => {
    for (const n of [0, 1, 2]) await run(n);
    await save("profile", { ...profile, costlyDebt: true }, at(3));
    await run(3);
    expect(claude.sent).toHaveLength(2);
    await run(48);
    expect(claude.sent).toHaveLength(3);
    await run(49);
    // Les gestes à détailler sont ceux de la nouvelle étape, le premier en tête.
    expect(claude.sent[2]!.messages[0]!.content).toMatch(/Gestes à détailler, le premier est celui en cours :\n- liste : .+\n- rembourser : /);
    await run(48 * 7);
    await run(48 * 7 + 1);
    expect(claude.sent).toHaveLength(5);
  });
  it("ne redemande rien pour un geste coché, et n'envoie ni la plateforme ni le fonds", async () => {
    for (const n of [0, 1, 2]) await run(n);
    await save("parcours", { done: ["ranger", "virement"], way: "libre", platform: "fortuneo", fund: "FR001400U5Q4", day: 5 }, at(3));
    await run(50);
    expect(claude.sent).toHaveLength(2);
    for (const n of [48 * 7, 48 * 7 + 1]) await run(n);
    const text = String(claude.sent.at(-1)!.messages[0]!.content);
    expect(text).toMatch(/celui en cours :\n- objectif : /);
    expect(text.toLowerCase()).not.toMatch(/fortuneo|fr001400u5q4/);
  });
  it("détaille la suite quand une étape est mise de côté", async () => {
    await save("profile", { ...profile, taxIncome: undefined }, at(1));
    await save("account:lep", { id: "lep", name: "LEP", envelope: "LEP", pocket: "reserve", hidden: true }, at(1));
    for (const n of [0, 1, 2]) await run(n);
    expect(String(claude.sent.at(-1)!.messages[0]!.content)).toContain("celui en cours :\n- droit : ");
    await save("parcours", { aside: { lep: null } }, at(3));
    await run(49);
    const text = String(claude.sent.at(-1)!.messages[0]!.content);
    expect(text).toMatch(/Étape en cours : reserve .+ Étape suivante : pea /);
    expect(text).toContain("celui en cours :\n- ranger : ");
  });
  it("laisse lire des conseils écrits par étape, et sert une application pas encore rechargée", async () => {
    base.sqlite.prepare("INSERT INTO advice (kind, written_at, body) VALUES ('conseils', '2026-12-20T06:00:00.000Z', ?)").run(JSON.stringify({ long: { title: "x", why: "y", amount: null }, court: null, changes: [], guides: [{ step: "reserve", how: ["x"], watch: null }], review: null, forStep: "reserve", forLevel: 0 }));
    expect((await bundle()).advice!.gestures).toBeUndefined();
    for (const n of [0, 1, 2]) await run(n);
    expect((await bundle()).advice).toMatchObject({ long: null, guides: [], gestures: advice.gestures });
  });
  it("attend que la situation soit décrite", async () => {
    base.sqlite.exec("DELETE FROM documents");
    for (const n of [0, 1, 2]) await run(n);
    expect(claude.sent).toHaveLength(1);
  });
  it("s'arrête au plafond du mois, et reprend le mois suivant", async () => {
    const spend = (input: number) => base.sqlite.prepare("INSERT OR REPLACE INTO jobs (id, kind, state, cause, usage, created_at, updated_at) VALUES ('cher', 'bilan', 'fait', 'x', ?, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')").run(JSON.stringify({ input, output: 0, searches: 500 }));
    // 500 recherches à 5 $, et 2 $ par million de jetons lus.
    spend(10_000_000);
    await run(0);
    expect(claude.sent).toHaveLength(0);
    expect((await bundle()).jobs.find((j) => j.kind === "reperes")).toMatchObject({ state: "attente", error: expect.stringContaining("Plafond") });
    await run(48 * 5);
    expect(claude.sent).toHaveLength(1);
    expect((await bundle()).jobs.find((j) => j.kind === "reperes")!.error).toBeNull();
  });
  it("continue juste sous le plafond", async () => {
    base.sqlite.prepare("INSERT INTO jobs (id, kind, state, cause, usage, created_at, updated_at) VALUES ('cher', 'bilan', 'fait', 'x', ?, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')").run(JSON.stringify({ input: 9_900_000, output: 0, searches: 500 }));
    await run(0);
    expect(claude.sent).toHaveLength(1);
  });
  it("ne demande rien sans clé", async () => {
    delete env.ANTHROPIC_API_KEY;
    await run(0);
    expect(claude.sent).toHaveLength(0);
    expect(await bundle()).toMatchObject({ configured: false, advice: null });
  });
});

describe("réponses inutilisables", () => {
  const bad: [string, () => unknown][] = [
    ["un refus", () => claude.wrote(advice, "refusal")],
    ["une réponse coupée", () => claude.wrote(advice, "max_tokens")],
    ["un schéma non respecté", () => claude.wrote(advice, "schema_enforcement_failed")],
    ["un JSON illisible", () => claude.wrote("{")],
    ["un lien", () => claude.wrote({ ...advice, court: { ...advice.court, why: "Va sur www.exemple.fr" } })],
    ["un titre trop long", () => claude.wrote({ ...advice, court: { ...advice.court, title: `{montant} ${"a".repeat(100)}` } })],
    ["un montant annoncé sans emplacement", () => claude.wrote({ ...advice, court: { ...advice.court, title: "Verse 500 €" } })],
    ["un geste inconnu", () => claude.wrote({ ...advice, gestures: [{ id: "court", why: "x", how: ["x"], watch: null }] })],
    ["une erreur du lot", () => ({ type: "errored", error: { type: "error", error: { type: "invalid_request_error", message: "non" } } })],
    ["un lot expiré", () => ({ type: "expired" })],
  ];
  it.each(bad)("rejette %s, trois fois, puis abandonne", async (_, reply) => {
    claude.reply = (p) => (p.tools ? claude.searched(landmarks) : reply());
    for (let n = 0; n < 10; n++) await run(n);
    expect(claude.sent).toHaveLength(4);
    const b = await bundle();
    expect(b.advice).toBeNull();
    expect(b.jobs[1]).toMatchObject({ state: "échec", error: expect.any(String) });
  });
  it("garde les conseils précédents après un échec", async () => {
    for (const n of [0, 1, 2]) await run(n);
    claude.reply = () => claude.wrote("{");
    for (let n = 0; n < 10; n++) await run(48 * 7 + n);
    const b = await bundle();
    expect(b.advice!.gestures).toEqual(advice.gestures);
    expect(b.jobs.slice(0, 2).map((j) => j.state)).toEqual(["échec", "échec"]);
  });
  it("reprend une recherche interrompue avec ce qui a déjà été lu", async () => {
    const start = [{ type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: PAGE, title: "Livret A" }] }];
    claude.reply = (p, n) => (!p.tools ? claude.wrote(advice) : n === 1 ? claude.message(start, "pause_turn") : claude.wrote(landmarks));
    await run(0);
    await run(1);
    expect(claude.sent[1]!.messages[1]).toEqual({ role: "assistant", content: start });
    await run(2);
    expect((await bundle()).facts.map((f) => f.id)).toEqual(["peaPlafond"]);
  });
  it("ne redemande pas une réponse déjà payée quand sa lecture échoue", async () => {
    await run(0);
    claude.status = 401;
    await run(1);
    expect((await bundle()).jobs[0]).toMatchObject({ state: "envoyé", error: "Anthropic refuse la clé de MTM" });
    claude.status = 200;
    await run(2);
    expect((await bundle()).jobs[0]).toMatchObject({ state: "fait", error: null });
    expect(claude.sent.filter((p) => p.tools)).toHaveLength(1);
  });
});

describe("bilan de la semaine", () => {
  const order = { id: "a", asset: "AI", quantity: 5, kind: "marché", limit: null, why: "Je veux apprendre", horizon: "semaines", placedAt: "2026-12-23T10:00:00Z", exits: [{ at: "2026-12-23T10:00:00Z", price: 160 }, { at: "2026-12-24T10:00:00Z", price: 150 }], broken: ["taille"], sale: null };
  const lessons = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, 1]));
  it("envoie le journal fictif, à part de l'argent réel, et rend un bilan pour ce niveau", async () => {
    const review = { good: "Tu écris tes raisons.", fix: "Ne baisse pas ton cours de sortie.", next: "Refais un calcul de taille." };
    claude.reply = (p) => (p.tools ? claude.searched(landmarks) : claude.wrote({ ...advice, review }));
    await save("active", { startedOn: "2026-12-01", lessons, simulationOn: "2026-12-20" });
    await save("order:a", order);
    await save("fill:a", { state: "ouvert", bought: { day: "2026-12-23", price: 170 }, sold: null });
    for (const n of [0, 1, 2]) await run(n);
    const b = await bundle();
    expect(b.advice).toMatchObject({ forLevel: 2, review });
    expect(b.sent).toContain("niveau 2 sur 5, Simulation");
    expect(b.sent).toContain("Air Liquide : 5 titres, ordre au marché passé le 2026-12-23, acheté 170 € le 2026-12-23, encore détenu.");
    expect(b.sent).toContain("« Je veux apprendre ». Cours de sortie : 160 €, puis 150 € le 2026-12-24.");
    expect(b.sent).toContain("titre à plus de 20 % du portefeuille, cours de sortie abaissé");
    // L'argent fictif n'entre dans aucun total réel.
    const real = b.sent!.slice(0, b.sent!.indexOf("Court terme :"));
    expect(real).toContain("Aucun compte suivi");
    for (const fake of ["Air Liquide", "fictif"]) expect(real).not.toContain(fake);
    expect(claude.sent.filter((p) => p.tools).every((p) => !JSON.stringify(p).includes("Air Liquide"))).toBe(true);
  });
});

describe("démarches", () => {
  const PAGE = "https://www.lcl.fr/bourse/pea";
  const lcl = { id: "lcl", papers: ["Une pièce d'identité"], open: ["Fais la demande en ligne."], schedule: null, statement: "Dans ton espace.", source: PAGE };
  const found = (platforms: unknown) => claude.message([{ type: "web_search_tool_result", tool_use_id: "s", content: [PAGE, "https://blog.example.com/pea"].map((url) => ({ type: "web_search_result", url, title: "x" })) }, { type: "text", text: JSON.stringify({ platforms }) }]);
  it("garde les pages officielles lues, une fois tous les trente jours, sans dire quelle plateforme est choisie", async () => {
    await save("parcours", { platform: "fortuneo" });
    claude.replyProcedures = () => found([lcl, { ...lcl, id: "fortuneo", source: "https://blog.example.com/pea" }, { ...lcl, id: "revolut", source: `${PAGE}/jamais-lue` }, { ...lcl, id: "boursobank", open: [] }]);
    await run(0);
    await run(1);
    expect((await bundle()).procedures).toEqual([{ ...lcl, readOn: "2026-12-28" }]);
    expect(claude.procedures[0]!.messages).toEqual([{ role: "user", content: "Nous sommes le 2026-12-28. Relève les démarches." }]);
    expect(claude.procedures[0]!.model).toBe("claude-opus-5-6");
    // Le mois suivant commence quatre jours après : ce n'est pas une raison de repayer la même recherche.
    await run(48 * 4);
    await run(48 * 29);
    expect(claude.procedures).toHaveLength(1);
    await run(48 * 30);
    expect(claude.procedures).toHaveLength(2);
  });
  it("rejette un lien glissé dans le texte", async () => {
    claude.replyProcedures = () => found([{ ...lcl, statement: "Va sur www.exemple.fr" }]);
    for (let n = 0; n < 3; n++) await run(n);
    expect((await bundle()).procedures).toEqual([]);
  });
});

describe("comparatifs", () => {
  const FEES = "https://www.lcl.fr/tarifs";
  const FUND = "https://www.blackrock.com/fr/fonds";
  const lcl = { id: "lcl", pea: true, perOrder: 2.5, perMonth: 7.5, how: "Par ordre.", source: FEES };
  const fund = { name: "Fonds monde", isin: "IE0002XZSHO1", index: "MSCI World", fee: 0.2, size: 1851.4, source: FUND };
  const found = (v: unknown) =>
    claude.message([
      { type: "web_search_tool_result", tool_use_id: "s", content: [FEES, FUND, "https://comparateur.example.com/pea"].map((url) => ({ type: "web_search_result", url, title: "x" })) },
      { type: "text", text: JSON.stringify(v) },
    ]);
  it("garde les seuls tarifs lus sur un site officiel et plausibles, une fois tous les trente jours", async () => {
    claude.replyCompared = () =>
      found({
        platforms: [lcl, { ...lcl, id: "fortuneo", source: "https://comparateur.example.com/pea" }, { ...lcl, id: "boursobank", perOrder: 400 }, { ...lcl, id: "revolut", source: FUND }],
        funds: [fund, { ...fund, isin: "IE0002XZSHO2" }, { ...fund, isin: "FR001400U5Q4", fee: 20 }, { ...fund, isin: "FR0011871128", source: FEES }],
      });
    await run(0);
    await run(1);
    const { comparison } = await bundle();
    expect(comparison!.platforms).toEqual([{ ...lcl, readOn: "2026-12-28" }]);
    expect(comparison!.funds).toEqual([{ ...fund, size: 1851, readOn: "2026-12-28" }]);
    expect(claude.compared[0]!.messages).toEqual([{ role: "user", content: "Nous sommes le 2026-12-28. Relève les tarifs." }]);
    expect(claude.compared[0]!.model).toBe("claude-opus-5-6");
    // Le mois suivant commence quatre jours après : ce n'est pas une raison de repayer la même recherche.
    await run(48 * 4);
    await run(48 * 29);
    expect(claude.compared).toHaveLength(1);
    await run(48 * 30);
    expect(claude.compared).toHaveLength(2);
  });
  it("garde les offres annexes lisibles et laisse les autres de côté", async () => {
    const managed = { yearly: 1.65, min: 10_000, source: FEES };
    const deal = { platform: "lcl", perOrder: 0, min: 100, source: FEES };
    claude.replyCompared = () =>
      found({
        platforms: [{ ...lcl, at100: 0.5, at1000: 500, account: null, auto: null, house: { ...managed, source: "https://comparateur.example.com/pea" }, managed }],
        funds: [{ ...fund, reinvests: true, deals: [deal, { ...deal, platform: "inconnue" }, { ...deal, source: FUND }] }],
      });
    await run(0);
    await run(1);
    const { comparison } = await bundle();
    expect(comparison!.platforms).toEqual([{ ...lcl, at100: 0.5, auto: null, managed, readOn: "2026-12-28" }]);
    expect(comparison!.funds).toEqual([{ ...fund, size: 1851, reinvests: true, deals: [{ platform: "lcl", perOrder: 0, min: 100 }], readOn: "2026-12-28" }]);
  });
  it("relève les taux permanents des comptes rémunérés, et écarte les offres de bienvenue", async () => {
    const cash = { id: "revolut", tiers: [{ upTo: 500, rate: 2 }, { upTo: null, rate: 0.5 }], guaranteed: true, source: FEES };
    const read = async (list: unknown, day: number) => {
      claude.replyCompared = () => found({ platforms: [lcl], funds: [], cash: list });
      await run(48 * day);
      await run(48 * day + 1);
      return (await bundle()).comparison!.cash;
    };
    const bad = [[{ upTo: null, rate: 5.25 }], [{ upTo: null, rate: 1 }, { upTo: 500, rate: 1 }], [{ upTo: 500, rate: 1 }, { upTo: 400, rate: 1 }], []].map((tiers) => ({ ...cash, tiers }));
    expect(await read([...bad, { ...cash, id: "lcl" }, { ...cash, source: FUND }], 0)).toBeUndefined();
    expect(await read([cash, { ...cash, id: "trade-republic", tiers: [{ upTo: null, rate: 2.5 }], guaranteed: null }], 30)).toEqual([
      { ...cash, readOn: "2027-01-27" },
      { id: "trade-republic", tiers: [{ upTo: null, rate: 2.5 }], guaranteed: false, source: FEES, readOn: "2027-01-27" },
    ]);
  });
  it("s'arrête après trois échecs, une semaine", async () => {
    for (let n = 0; n < 12; n++) await run(n);
    expect(claude.compared).toHaveLength(3);
    expect((await bundle()).comparison).toBeNull();
  });
});

describe("demande de nouveaux conseils", () => {
  const refresh = () => createApp(undefined, claude.fetch).request("http://localhost/api/advice/refresh", { method: "POST", headers: { origin: "http://localhost" } }, env);
  it("refuse pendant une préparation, puis une deuxième fois le même jour", async () => {
    vi.useFakeTimers({ now: at(0), toFake: ["Date"] });
    try {
      claude.pending = true;
      await run(0);
      expect((await refresh()).status).toBe(409);
      claude.pending = false;
      await run(1);
      await run(2);
      vi.setSystemTime(at(3));
      expect(await (await refresh()).json()).toEqual({ error: expect.stringContaining("Réessaie demain") });
      vi.setSystemTime(at(48));
      expect((await refresh()).status).toBe(200);
      expect(claude.sent).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
