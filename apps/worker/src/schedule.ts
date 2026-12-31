import {
  about,
  type Action,
  actionTitle,
  type Advice,
  type AdviceBundle,
  AMOUNTS,
  type Comparison,
  type AmountRef,
  amountOf,
  computePortfolio,
  currentRules,
  daysBetween,
  describeActive,
  describeFlows,
  describeOutlook,
  describeLadder,
  describeDecisions,
  asideSteps,
  describePath,
  monthCard,
  describeRules,
  describeSignals,
  describeSite,
  type Fact,
  FACTS,
  gestureText,
  type Inputs,
  type Landmarks,
  mergeFacts,
  monthlyGesture,
  type News,
  nextGestures,
  type Procedure,
  savingsLadder,
  type SignalKind,
  STEPS,
  weekOf,
  type WeekLog,
} from "@mtm/core";
import type { Knowledge } from "./assistant.ts";
import { bankClient, refresh } from "./bank.ts";
import { parisDay, readContent, writeContent } from "./contents.ts";
import type { Env } from "./index.ts";
import { claude, collect, isActive, type Job, latestJob, queue, reports, type Save, submit } from "./jobs.ts";
import { readFlows, readMoves } from "./moves.ts";
import { readMarket, runMarket } from "./prices.ts";
import { readRates } from "./rates.ts";
import { readState, situationOf, type State } from "./state.ts";
import { readSignals, runWatch } from "./watch.ts";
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
  const bank = bankClient(env, request);
  if (bank) await attempt("banques", () => refresh(env.DB, bank, null, now, request));
  if (bank) await attempt("mouvements", () => readMoves(env.DB, bank, null, now));
  const key = env.EODHD_API_KEY;
  if (key) await attempt("cours", () => runMarket(env.DB, key, request, now));
  if (env.ANTHROPIC_API_KEY) {
    const client = claude(env.ANTHROPIC_API_KEY, request);
    await attempt("relevé des réponses", () => collect(env.DB, client, now, save(env.DB)));
    await attempt("demandes", () => plan(env.DB, now));
    await attempt("dépôt", () => submit(env.DB, client, now));
  }
  // En dernier : elle constate ce que les étapes précédentes ont changé.
  await attempt("veille", async () => runWatch(env.DB, await readFacts(env.DB), (await readContent<Landmarks>(env.DB, "reperes"))?.body.news ?? [], request, now));
}

export async function readFacts(db: D1Database): Promise<Fact[]> {
  const [rates, landmarks] = await Promise.all([readContent<Fact[]>(db, "taux"), readContent<Landmarks>(db, "reperes")]);
  return [...(rates?.body ?? []), ...(landmarks?.body.facts ?? [])];
}
const readRules = async (db: D1Database) => currentRules(await readFacts(db));

/** Une application pas encore rechargée lit ces deux champs sans vérifier qu'ils existent. */
const OLD_ADVICE = { long: null, guides: [] };

export async function readBundle(env: Env, now = new Date()): Promise<AdviceBundle> {
  const [facts, landmarks, advice, comparison, procedures, jobs, market, signals, flows, review] = await Promise.all([
    readFacts(env.DB),
    readContent<Landmarks>(env.DB, "reperes"),
    readContent<Advice>(env.DB, "conseils"),
    readContent<Comparison>(env.DB, "comparatifs"),
    readContent<Procedure[]>(env.DB, "demarches"),
    reports(env.DB),
    readMarket(env.DB, now),
    readSignals(env.DB, now),
    readFlows(env.DB, now),
    readContent(env.DB, "bilan"),
  ]);
  return {
    configured: Boolean(env.ANTHROPIC_API_KEY),
    facts,
    news: landmarks?.body.news ?? [],
    advice: advice && { ...OLD_ADVICE, ...advice.body, writtenAt: advice.writtenAt },
    sent: advice?.input ?? null,
    comparison: comparison?.body ?? null,
    procedures: procedures?.body ?? [],
    jobs,
    market: { configured: Boolean(env.EODHD_API_KEY), ...market },
    signals,
    flows,
    sentReview: review?.input ?? null,
  };
}

/**
 * Pour qui et pour quoi un conseil est écrit. Quand cette empreinte change, il faut le réécrire.
 * Les gestes restants d'une étape sont détaillés d'un coup : en franchir un ne redemande rien.
 */
const stampOf = (s: State) => ({ by: "geste", step: s.plan?.steps.find((x) => x.state === "maintenant")?.id ?? null, level: s.journey.status.level });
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
    if (job.kind === "bilan") return [writeContent(db, "bilan", { month: job.cause, ...(body as object) }, now, job.input!)];
    if (job.kind !== "conseils") return [writeContent(db, job.kind, body, now)];
    const written = body as WrittenAdvice;
    const news = (await readContent<Landmarks>(db, "reperes"))?.body.news ?? [];
    const [stamp] = JSON.parse(job.cause.slice(job.cause.indexOf("|") + 1)) as [ReturnType<typeof stampOf>];
    const advice: Advice = { ...written, changes: written.changes.flatMap((c) => news.filter((n) => n.id === c.news).map((n) => ({ news: n, forYou: c.forYou }))), forLevel: stamp.level };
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

/**
 * Ce que l'assistant sait. `situation` est affiché tel quel dans son écran : tout ce qui parle de la personne y est.
 * `site` ne contient que des textes publics de l'application.
 */
export async function assistantContext(db: D1Database, now: Date) {
  const [facts, landmarks, advice, comparison, procedures, signals] = await Promise.all([
    readFacts(db),
    readContent<Landmarks>(db, "reperes"),
    readContent<Advice>(db, "conseils"),
    readContent<Comparison>(db, "comparatifs"),
    readContent<Procedure[]>(db, "demarches"),
    readSignals(db, now),
  ]);
  const s = await readState(db, now, currentRules(facts));
  const inputs: Inputs | null = s.profile && { accounts: s.accounts, portfolio: computePortfolio(s.events, s.market.held), profile: s.profile, rules: s.rules, flows: s.flows, today: s.today, aside: asideSteps(s.choices, s.today) };
  const current = advice?.body;
  const action = (a: Action | null) => (a && s.plan ? actionTitle(a, s.plan, about) : null);
  const court = current && action(current.court);
  const news = landmarks?.body.news ?? [];
  const guide = current?.gestures?.find((g) => g.id === s.long?.path.current?.gesture);
  const recent = describeSignals(signals, s.accounts);
  const situation = [
    situationOf(s),
    ...describeFlows(s.flows),
    ...(inputs && s.accounts.length > 0 ? ["", ...describeOutlook(inputs)] : []),
    ...(s.long ? ["", ...describePath(s.long.path, s.long.context, about), "", ...describeDecisions(s.choices, s.long.context.plan, comparison?.body ?? null, monthCard({ ...s.long.context, accounts: s.accounts, events: s.events, flows: s.flows, today: s.today }), about), "", ...describeLadder(savingsLadder(s.long.context.plan, s.long.context.reserves, s.rules), about)] : []),
    ...(guide ? [`Mode d'emploi de ce geste, rédigé par Claude : ${guide.why} ${guide.how.join(" ")}${guide.watch ? ` À surveiller : ${guide.watch}` : ""}`] : []),
    "",
    ...describeActive(s.progress, s.journey, s.trades, s.today),
    ...(facts.length > 0 ? ["", "Repères publics :", ...describeFacts(facts, s.today)] : []),
    ...(news.length > 0 ? ["", "Nouveautés publiques :", ...news.map((n) => `- ${describeNews(n)}`)] : []),
    ...(court || current?.review ? ["", `Conseils affichés par MTM, rédigés le ${parisDay(new Date(advice!.writtenAt))} :`] : []),
    ...(court ? [`- Court terme : ${court}. ${current!.court!.why}`] : []),
    ...(current?.review ? [`- Bilan de la semaine. Bien fait : ${current.review.good} À corriger : ${current.review.fix} À travailler : ${current.review.next}`] : []),
    ...(recent.length > 0 ? ["", ...recent] : []),
  ].join("\n");
  return { situation, rules: s.rules, site: describeSite(facts, comparison?.body ?? null, procedures?.body), inputs } satisfies Knowledge;
}

async function askAdvice(db: D1Database, s: State): Promise<string> {
  const [facts, landmarks] = await Promise.all([readFacts(db), readContent<Landmarks>(db, "reperes")]);
  const plan = s.plan!;
  const now = plan.steps.findIndex((x) => x.state === "maintenant");
  const later = plan.steps.findIndex((x, i) => i > now && x.state === "ensuite");
  const paused = plan.steps.some((x) => x.state === "de côté");
  const step = (i: number) => (plan.steps[i] ? `${plan.steps[i].id} (${STEPS[plan.steps[i].id]})` : "aucune");
  const last = new Date(Date.parse(s.today) - 7 * 86_400_000).toISOString().slice(0, 10);
  const done = [last, s.today].flatMap((d) => (s.documents.find((x) => x.key === `week:${weekOf(d)}`)?.body as WeekLog | undefined)?.done ?? []);
  const news = (landmarks?.body.news ?? []).map((n) => `- ${n.id} : ${describeNews(n)}`);
  const { path, context } = s.long!;
  const gestures = nextGestures(path).map((id) => {
    const { title, text } = gestureText(id, context, about);
    return `- ${id} : ${title}. ${text}`;
  });
  return [
    situationOf(s),
    ...describeFlows(s.flows),
    "",
    `Étape en cours : ${now >= 0 ? step(now) : paused ? "aucune, le reste attend une étape mise de côté" : "toutes les étapes sont faites, continuer les versements"}. Étape suivante : ${now < 0 ? "aucune" : step(later)}.`,
    ...(gestures.length > 0 ? ["Gestes à détailler, le premier est celui en cours :", ...gestures] : ["Gestes à détailler : aucun."]),
    "",
    "Montants utilisables, par leur nom :",
    ...(Object.keys(AMOUNTS) as AmountRef[]).map((ref) => `- ${ref} : ${AMOUNTS[ref]}, environ ${about(amountOf(plan, ref))}`),
    "",
    `Règles publiques : ${describeRules(s.rules)}`,
    ...describeFacts(facts, s.today),
    "",
    ...(news.length > 0 ? ["Nouveautés publiques, avec leur identifiant :", ...news] : ["Aucune nouveauté publique relevée."]),
    "",
    ...describeActive(s.progress, s.journey, s.trades, s.today),
    `Action court terme cochée depuis une semaine : ${done.includes("court") ? "oui" : "non"}.`,
  ].join("\n");
}

const queueAdvice = async (db: D1Database, s: State, now: Date) => queue(db, "conseils", causeOf(s), await askAdvice(db, s), now);
const createdOn = (job: Job) => parisDay(new Date(job.created_at));

/** Le type des faits du mois, sans nom, montant ni date. Les autres ne disent rien des comptes. */
const REVIEWED: Partial<Record<SignalKind, string>> = {
  etape: "une étape du plan franchie",
  reserve: "la réserve a passé un palier",
  dort: "de l'argent dormait sur les comptes courants",
  geste: "le virement d'épargne prévu a été fait",
  versement: "le versement vers les placements a été fait",
  oubli: "aucun versement vers les placements depuis plus d'un mois",
  ecart: "la répartition s'est éloignée de celle du plan",
  plafond: "un livret approche de son plafond",
  retard: "la paie est arrivée en retard",
  profil: "les dépenses ont dépassé celles déclarées",
  regulier: "un nouveau prélèvement régulier est apparu",
  frais: "des frais bancaires ont été payés",
  creux: "le compte courant risquait d'être trop bas avant la paie",
};
/** Au début du mois, quand le mois précédent est entièrement lu. Après le 10, il n'intéresse plus. */
async function planReview(db: D1Database, now: Date) {
  const today = parisDay(now);
  if (Number(today.slice(8)) > 10) return;
  const month = new Date(Date.parse(`${today.slice(0, 7)}-01`) - 86_400_000).toISOString().slice(0, 7);
  const latest = await latestJob(db, "bilan");
  if (isActive(latest) || latest?.cause === month) return;
  const s = await readState(db, now, await readRules(db));
  if (!s.plan || !s.profile || !s.flows?.complete.includes(month)) return;
  const gesture = monthlyGesture(s.plan);
  const step = s.plan.steps.find((x) => x.state === "maintenant");
  const kinds = new Set((await readSignals(db, now)).filter((x) => x.day.startsWith(month)).map((x) => x.kind));
  const noticed = [...kinds].flatMap((k) => REVIEWED[k] ?? []);
  const input = [
    `Mois du bilan : ${month}.`,
    ...describeFlows(s.flows),
    `Déclaré par la personne : ${about(s.profile.income)} de revenus et ${about(s.profile.expenses)} de dépenses par mois.`,
    gesture ? `Le plan prévoit de mettre de côté ${about(gesture.amount)} par mois, vers ${gesture.to === "réserve" ? "la réserve de sécurité" : "les placements et les livrets"}.` : "Le plan ne prévoit pas encore de versement mensuel.",
    `Étape en cours : ${step ? STEPS[step.id] : s.plan.steps.some((x) => x.state === "de côté") ? "aucune, le reste attend une étape mise de côté" : "toutes les étapes sont faites, continuer les versements"}.`,
    `Faits remarqués pendant le mois : ${noticed.length > 0 ? noticed.join(", ") : "aucun"}.`,
  ].join("\n");
  await queue(db, "bilan", month, input, now);
}

/** Une réponse valable un trimestre. Après un échec, on attend une semaine avant de repayer. */
const isDue = (job: Job | null, today: string, days: number) => !isActive(job) && (!job || daysBetween(createdOn(job), today) >= (job.state === "échec" ? 7 : days));
/** Décide ce qu'il faut demander à Claude. */
async function plan(db: D1Database, now: Date) {
  await planReview(db, now);
  const today = parisDay(now);
  // Les tarifs et les démarches changent peu : un relevé par mois, au premier passage du mois.
  for (const [kind, what] of [["comparatifs", "les tarifs"], ["demarches", "les démarches"]] as const) {
    const last = await latestJob(db, kind);
    if (isDue(last, today, 0) && (!last || last.state === "échec" || createdOn(last).slice(0, 7) !== today.slice(0, 7))) await queue(db, kind, today.slice(0, 7), `Nous sommes le ${today}. Relève ${what}.`, now);
  }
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
  const [landmarks, advice] = await Promise.all([latestJob(db, "reperes"), latestJob(db, "conseils")]);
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
