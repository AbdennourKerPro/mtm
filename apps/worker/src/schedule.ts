import {
  about,
  type Action,
  actionTitle,
  type Advice,
  type AdviceBundle,
  AMOUNTS,
  type Comparison,
  type Course,
  type AmountRef,
  amountOf,
  currentRules,
  daysBetween,
  describeActive,
  describeRules,
  type Fact,
  FACTS,
  type Landmarks,
  LESSONS,
  mergeFacts,
  type News,
  STEPS,
  weekOf,
  type WeekLog,
} from "@mtm/core";
import { parisDay, readContent, writeContent } from "./contents.ts";
import type { Env } from "./index.ts";
import { claude, collect, isActive, type Job, latestJob, queue, reports, type Save, submit } from "./jobs.ts";
import { readMarket, runSimulation } from "./prices.ts";
import { readRates } from "./rates.ts";
import { readState, situationOf, type State } from "./state.ts";
import type { WrittenAdvice } from "./writers.ts";

/** Une étape en panne n'arrête pas les suivantes : le prochain passage la reprendra. */
async function attempt(name: string, step: () => Promise<unknown>) {
  try {
    await step();
  } catch (error) {
    console.error("Passage planifié", name, error instanceof Error ? error.message : "erreur inconnue");
  }
}

/** Toutes les demi-heures. Chaque tâche est sans effet si elle est déjà faite. */
export async function tick(env: Env, now: Date, request: typeof fetch = (...args) => fetch(...args)) {
  await attempt("taux", () => readRates(env.DB, request, now));
  const key = env.EODHD_API_KEY;
  if (key) await attempt("cours", () => runSimulation(env.DB, key, request, now));
  if (!env.ANTHROPIC_API_KEY) return;
  const client = claude(env.ANTHROPIC_API_KEY, request);
  await attempt("relevé des réponses", () => collect(env.DB, client, now, save(env.DB)));
  await attempt("demandes", () => plan(env.DB, now));
  await attempt("dépôt", () => submit(env.DB, client, now));
}

export async function readFacts(db: D1Database): Promise<Fact[]> {
  const [rates, landmarks] = await Promise.all([readContent<Fact[]>(db, "taux"), readContent<Landmarks>(db, "reperes")]);
  return [...(rates?.body ?? []), ...(landmarks?.body.facts ?? [])];
}
const readRules = async (db: D1Database) => currentRules(await readFacts(db));

export async function readBundle(env: Env): Promise<AdviceBundle> {
  const [facts, landmarks, advice, course, comparison, jobs, market] = await Promise.all([
    readFacts(env.DB),
    readContent<Landmarks>(env.DB, "reperes"),
    readContent<Advice>(env.DB, "conseils"),
    readContent<Course>(env.DB, "lecons"),
    readContent<Comparison>(env.DB, "comparatifs"),
    reports(env.DB),
    readMarket(env.DB),
  ]);
  return {
    configured: Boolean(env.ANTHROPIC_API_KEY),
    facts,
    news: landmarks?.body.news ?? [],
    advice: advice && { ...advice.body, writtenAt: advice.writtenAt },
    sent: advice?.input ?? null,
    course: course?.body ?? null,
    comparison: comparison?.body ?? null,
    jobs,
    market: { configured: Boolean(env.EODHD_API_KEY), ...market },
  };
}

/** Pour qui et pour quoi un conseil est écrit. Quand cette empreinte change, il faut le réécrire. */
const stampOf = (s: State) => ({ step: s.plan?.steps.find((x) => x.state === "maintenant")?.id ?? null, level: s.journey.status.level });
const causeOf = (s: State) => {
  const p = s.profile!;
  return `${weekOf(s.today)}|${JSON.stringify([stampOf(s), p.steady, p.costlyDebt, p.horizon, p.reaction, s.plan!.lep, s.plan!.overspending])}`;
};

const save =
  (db: D1Database): Save =>
  async (job, body, now) => {
    if (job.kind === "reperes") {
      const before = await readContent<Landmarks>(db, "reperes");
      const fresh = body as Landmarks;
      return [writeContent(db, "reperes", { facts: mergeFacts(before?.body.facts ?? [], fresh.facts), news: fresh.news } satisfies Landmarks, now)];
    }
    if (job.kind !== "conseils") return [writeContent(db, job.kind, body, now)];
    const written = body as WrittenAdvice;
    const news = (await readContent<Landmarks>(db, "reperes"))?.body.news ?? [];
    const [stamp] = JSON.parse(job.cause.slice(job.cause.indexOf("|") + 1)) as [ReturnType<typeof stampOf>];
    const advice: Advice = { ...written, changes: written.changes.flatMap((c) => news.filter((n) => n.id === c.news).map((n) => ({ news: n, forYou: c.forYou }))), forStep: stamp.step, forLevel: stamp.level };
    return [writeContent(db, "conseils", advice, now, job.input!)];
  };

const askLandmarks = (today: string) => `Nous sommes le ${today}. Relève les repères et les nouveautés.`;

const describeFacts = (facts: Fact[], today: string) =>
  facts.map((f) => {
    const { name, unit } = FACTS[f.id];
    const moved = f.previous !== undefined && f.changedOn && daysBetween(f.changedOn, today) <= 30;
    return `- ${name} : ${f.value.toLocaleString("fr-FR")} ${unit}, lu le ${f.readOn}${moved ? `, contre ${f.previous!.toLocaleString("fr-FR")} avant le ${f.changedOn}` : ""}`;
  });
const describeNews = (n: News) => `${n.title} ${n.summary}${n.day ? ` (${n.day})` : ""}`;

/** Tout ce que l'assistant reçoit, affiché tel quel dans son écran : la situation, le parcours fictif, et les mêmes faits et conseils que les autres écrans. */
export async function assistantContext(db: D1Database, now: Date) {
  const [facts, landmarks, advice] = await Promise.all([readFacts(db), readContent<Landmarks>(db, "reperes"), readContent<Advice>(db, "conseils")]);
  const s = await readState(db, now, currentRules(facts));
  const current = advice?.body;
  const action = (a: Action | null) => (a && s.plan ? actionTitle(a, s.plan, about) : null);
  const long = current && action(current.long);
  const court = current && action(current.court);
  const news = landmarks?.body.news ?? [];
  const text = [
    situationOf(s),
    "",
    ...describeActive(s.progress, s.journey, s.trades, s.today),
    ...(facts.length > 0 ? ["", "Repères publics :", ...describeFacts(facts, s.today)] : []),
    ...(news.length > 0 ? ["", "Nouveautés publiques :", ...news.map((n) => `- ${describeNews(n)}`)] : []),
    ...(current ? ["", `Conseils affichés par MTM, rédigés le ${parisDay(new Date(advice.writtenAt))} :`] : []),
    ...(long ? [`- Long terme : ${long}. ${current!.long!.why}`] : []),
    ...(court ? [`- Court terme : ${court}. ${current!.court!.why}`] : []),
    ...(current?.review ? [`- Bilan de la semaine. Bien fait : ${current.review.good} À corriger : ${current.review.fix} À travailler : ${current.review.next}`] : []),
  ].join("\n");
  return { text, rules: s.rules };
}

async function askAdvice(db: D1Database, s: State): Promise<string> {
  const [facts, landmarks] = await Promise.all([readFacts(db), readContent<Landmarks>(db, "reperes")]);
  const plan = s.plan!;
  const now = plan.steps.findIndex((x) => x.state === "maintenant");
  const step = (i: number) => (plan.steps[i] ? `${plan.steps[i].id} (${STEPS[plan.steps[i].id]})` : "aucune");
  const last = new Date(Date.parse(s.today) - 7 * 86_400_000).toISOString().slice(0, 10);
  const done = [last, s.today].flatMap((d) => (s.documents.find((x) => x.key === `week:${weekOf(d)}`)?.body as WeekLog | undefined)?.done ?? []);
  const news = (landmarks?.body.news ?? []).map((n) => `- ${n.id} : ${describeNews(n)}`);
  return [
    situationOf(s),
    "",
    `Étape en cours : ${now < 0 ? "toutes les étapes sont faites, continuer les versements" : step(now)}. Étape suivante : ${now < 0 ? "aucune" : step(now + 1)}.`,
    "Montants utilisables, par leur nom :",
    ...(Object.keys(AMOUNTS) as AmountRef[]).map((ref) => `- ${ref} : ${AMOUNTS[ref]}, environ ${about(amountOf(plan, ref))}`),
    "",
    `Règles publiques : ${describeRules(s.rules)}`,
    ...describeFacts(facts, s.today),
    "",
    ...(news.length > 0 ? ["Nouveautés publiques, avec leur identifiant :", ...news] : ["Aucune nouveauté publique relevée."]),
    "",
    ...describeActive(s.progress, s.journey, s.trades, s.today),
    `Actions cochées depuis une semaine : ${done.length > 0 ? done.map((d) => (d === "long" ? "long terme" : "court terme")).join(", ") : "aucune"}.`,
  ].join("\n");
}

const queueAdvice = async (db: D1Database, s: State, now: Date) => queue(db, "conseils", causeOf(s), await askAdvice(db, s), now);
const createdOn = (job: Job) => parisDay(new Date(job.created_at));

/** Une réponse valable un trimestre. Après un échec, on attend une semaine avant de repayer. */
const isDue = (job: Job | null, today: string, days: number) => !isActive(job) && (!job || daysBetween(createdOn(job), today) >= (job.state === "échec" ? 7 : days));
const askLessons = (db: D1Database, now: Date) => queue(db, "lecons", parisDay(now), `Nous sommes le ${parisDay(now)}. Écris les ${LESSONS.length} leçons.`, now);
const hasStarted = async (db: D1Database) => (await db.prepare("SELECT key FROM documents WHERE key = 'active'").first()) !== null;

/** Décide ce qu'il faut demander à Claude. */
async function plan(db: D1Database, now: Date) {
  const today = parisDay(now);
  // Les leçons s'écrivent quand la personne commence le parcours, pas avant.
  if (isDue(await latestJob(db, "lecons"), today, 90) && (await hasStarted(db))) await askLessons(db, now);
  // Les tarifs changent peu : un relevé par mois, au premier passage du mois.
  const compared = await latestJob(db, "comparatifs");
  if (isDue(compared, today, 0) && (!compared || compared.state === "échec" || createdOn(compared).slice(0, 7) !== today.slice(0, 7))) await queue(db, "comparatifs", today.slice(0, 7), `Nous sommes le ${today}. Relève les tarifs.`, now);
  let landmarks = await latestJob(db, "reperes");
  if (!isActive(landmarks) && (!landmarks || weekOf(createdOn(landmarks)) !== weekOf(today))) {
    await queue(db, "reperes", weekOf(today), askLandmarks(today), now);
    landmarks = await latestJob(db, "reperes");
  }
  // Les conseils s'appuient sur les repères de la semaine : ils attendent qu'ils soient arrivés, ou abandonnés.
  if (isActive(landmarks)) return;
  const advice = await latestJob(db, "conseils");
  if (isActive(advice)) return;
  const state = await readState(db, now, await readRules(db));
  if (!state.plan) return;
  const cause = causeOf(state);
  // De nouveaux repères redemandent des conseils, même si rien d'autre n'a changé.
  const renewed = landmarks?.state === "fait" && advice !== null && landmarks.created_at > advice.created_at;
  if (advice?.cause === cause && !renewed) return;
  // Un changement en cours de semaine ne redemande des conseils qu'une fois par jour.
  if (advice && !renewed && createdOn(advice) === today && weekOf(createdOn(advice)) === cause.slice(0, 8)) return;
  await queueAdvice(db, state, now);
}

export class RefreshRefused extends Error {}
/** Bouton « Actualiser » : une réussite par jour, et de quoi réessayer après une panne. */
export async function refreshAdvice(env: Env, now: Date, request: typeof fetch = (...args) => fetch(...args)) {
  const db = env.DB;
  if (!env.ANTHROPIC_API_KEY) throw new RefreshRefused("La clé de Claude n’est pas en place.");
  const [landmarks, advice, lessons] = await Promise.all([latestJob(db, "reperes"), latestJob(db, "conseils"), latestJob(db, "lecons")]);
  // Des leçons en échec se redemandent seules, sans attendre la semaine ni la limite d'un conseil par jour.
  if (lessons?.state === "échec") {
    await askLessons(db, now);
    return submit(db, claude(env.ANTHROPIC_API_KEY, request), now);
  }
  if (isActive(landmarks) || isActive(advice)) throw new RefreshRefused("Des conseils sont déjà en préparation.");
  if (advice?.state === "fait" && createdOn(advice) === parisDay(now)) throw new RefreshRefused("Tes conseils ont déjà été rédigés aujourd’hui. Réessaie demain.");
  if (!landmarks || landmarks.state === "échec") await queue(db, "reperes", weekOf(parisDay(now)), askLandmarks(parisDay(now)), now);
  else {
    const state = await readState(db, now, await readRules(db));
    if (!state.plan) throw new RefreshRefused("Décris d’abord ta situation dans l’écran Long terme.");
    await queueAdvice(db, state, now);
  }
  await submit(db, claude(env.ANTHROPIC_API_KEY, request), now);
}
