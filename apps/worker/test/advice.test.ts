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
  long: { title: "Verse {montant} sur ton livret", why: "Ta réserve n'est pas complète.", amount: "cushionPayment" },
  court: null,
  changes: [
    { news: "2026-12-28-1", forYou: "Une partie de ta réserve y est." },
    { news: "inconnue", forYou: "Rien." },
  ],
  guides: [{ step: "reserve", how: ["Programme un virement."], watch: null }],
  review: null,
};

type Params = { messages: { role: string; content: unknown }[]; tools?: { allowed_domains: string[] }[]; system: string };
/** Un faux service de lots : chaque demande reçoit la réponse préparée pour elle. */
class Claude {
  sent: Params[] = [];
  /** Le relevé mensuel des tarifs suit son propre rythme : compté à part. */
  compared: Params[] = [];
  replyCompared: () => unknown = () => this.wrote("{");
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
      const list = prices ? this.compared : this.sent;
      list.push(r!.params);
      const next = `b${prices ? 9 : 1}${list.length}`;
      this.results.set(next, { custom_id: r!.custom_id, result: prices ? this.replyCompared() : this.reply(r!.params, this.sent.length) });
      return Response.json({ id: next, type: "message_batch", processing_status: "in_progress" });
    }
    if (init?.method?.toUpperCase() === "DELETE") return (this.deleted += id!.startsWith("b9") ? 0 : 1), Response.json({ id, type: "message_batch_deleted" });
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
    expect(b.advice).toMatchObject({ long: advice.long, forStep: "reserve", forLevel: 0, guides: advice.guides });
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
    expect((await bundle()).advice!.forStep).toBe("dettes");
    await run(48 * 7);
    await run(48 * 7 + 1);
    expect(claude.sent).toHaveLength(5);
  });
  it("attend que la situation soit décrite", async () => {
    base.sqlite.exec("DELETE FROM documents");
    for (const n of [0, 1, 2]) await run(n);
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
    ["un lien", () => claude.wrote({ ...advice, long: { ...advice.long, why: "Va sur www.exemple.fr" } })],
    ["un titre trop long", () => claude.wrote({ ...advice, long: { ...advice.long, title: `{montant} ${"a".repeat(100)}` } })],
    ["un montant annoncé sans emplacement", () => claude.wrote({ ...advice, long: { ...advice.long, title: "Verse 500 €" } })],
    ["une étape inconnue", () => claude.wrote({ ...advice, guides: [{ step: "court", how: ["x"], watch: null }] })],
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
    expect(b.advice!.long).toEqual(advice.long);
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
    claude.reply = (p) => (p.system.includes("cours d'investissement actif") ? claude.wrote("{") : p.tools ? claude.searched(landmarks) : claude.wrote({ ...advice, review }));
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

describe("leçons", () => {
  const lesson = (number: number) => ({
    number,
    intro: "À quoi ça sert.",
    sections: [{ title: "Un", text: "Texte." }, { title: "Deux", text: "Texte." }],
    example: "10 fois 2 font 20.",
    remember: "Une phrase.",
    questions: [0, 1, 2, 3, 4].map((q) => ({ question: `Question ${q} ?`, choices: ["Juste", "Faux", "Autre"], answer: 0, why: "Parce que." })),
    sources: [PAGE, "https://www.service-public.gouv.fr/jamais-lue"],
  });
  const eight = [1, 2, 3, 4, 5, 6, 7, 8].map(lesson);
  const isCourse = (p: Params) => p.system.includes("cours d'investissement actif");
  const answerCourse = (v: unknown) => (claude.reply = (p) => (isCourse(p) ? claude.searched(v) : p.tools ? claude.searched(landmarks) : claude.wrote(advice)));
  const start = () => save("active", { startedOn: "2026-12-28", lessons: {} });

  it("les écrit au démarrage du parcours, une fois par trimestre, sans rien de personnel", async () => {
    answerCourse({ lessons: eight });
    await run(0);
    expect(claude.sent.some(isCourse)).toBe(false);
    await start();
    await run(1);
    await run(2);
    const asked = claude.sent.filter(isCourse);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.messages).toEqual([{ role: "user", content: "Nous sommes le 2026-12-28. Écris les 8 leçons." }]);
    const { course } = await bundle();
    expect(course!.lessons).toHaveLength(8);
    expect(course!.lessons[0]!.sources).toEqual([PAGE]);
    for (const l of course!.lessons) for (const q of l.questions) expect(q.choices[q.answer]).toBe("Juste");
    expect(new Set(course!.lessons[0]!.questions.map((q) => q.answer)).size).toBe(3);
    await run(48 * 89);
    expect(claude.sent.filter(isCourse)).toHaveLength(1);
    await run(48 * 91);
    expect(claude.sent.filter(isCourse)).toHaveLength(2);
  });
  const bad: [string, unknown[]][] = [
    ["une leçon absente", eight.slice(1)],
    ["une bonne réponse inconnue", [{ ...lesson(1), questions: lesson(1).questions.map((q) => ({ ...q, answer: 3 })) }, ...eight.slice(1)]],
    ["des frais sans source", eight.map((l) => ({ ...l, sources: [] }))],
  ];
  it.each(bad)("rejette %s, puis attend une semaine", async (_, lessons) => {
    answerCourse({ lessons });
    await start();
    for (let n = 0; n < 10; n++) await run(n);
    expect(claude.sent.filter(isCourse)).toHaveLength(3);
    expect((await bundle()).course).toBeNull();
    await run(48 * 8);
    expect(claude.sent.filter(isCourse)).toHaveLength(4);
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
  it("garde les seuls tarifs lus sur un site officiel et plausibles, une fois par mois", async () => {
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
    await run(48 * 3);
    expect(claude.compared).toHaveLength(1);
    await run(48 * 4);
    expect(claude.compared).toHaveLength(2);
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
