import Anthropic from "@anthropic-ai/sdk";
import type { AdviceKind, JobReport } from "@mtm/core";
import { parisDay } from "./contents.ts";
import { batchCost, MONTHLY_CAP, WRITER } from "./model.ts";
import { InvalidAnswer, normalUrl, WRITERS } from "./writers.ts";

const MAX_TOKENS = 32_000;
const MAX_ATTEMPTS = 3;
/** Un dépôt interrompu par une panne du serveur est repris après ce délai. */
const STUCK_MS = 60 * 60_000;

export interface Job {
  id: string;
  kind: AdviceKind;
  state: JobReport["state"];
  cause: string;
  batch_id: string | null;
  input: string | null;
  paused: string | null;
  attempts: number;
  error: string | null;
  usage: string | null;
  created_at: string;
  updated_at: string;
}
type Usage = NonNullable<JobReport["usage"]>;
export type Save = (job: Job, body: unknown, now: Date) => Promise<D1PreparedStatement[]>;

export const claude = (apiKey: string, request?: typeof fetch) => new Anthropic({ apiKey, maxRetries: 1, ...(request ? { fetch: request } : {}) });

export const latestJob = (db: D1Database, kind: AdviceKind) => db.prepare("SELECT * FROM jobs WHERE kind = ?1 ORDER BY created_at DESC, id DESC LIMIT 1").bind(kind).first<Job>();
export const isActive = (job: Job | null) => job !== null && job.state !== "fait" && job.state !== "échec";

export async function reports(db: D1Database): Promise<JobReport[]> {
  const jobs = await Promise.all((Object.keys(WRITERS) as AdviceKind[]).map((kind) => latestJob(db, kind)));
  return jobs.flatMap((j) => (j ? [{ kind: j.kind, state: j.state, updatedAt: j.updated_at, error: j.error, usage: j.usage ? (JSON.parse(j.usage) as Usage) : null }] : []));
}

export const queue = (db: D1Database, kind: AdviceKind, cause: string, input: string, now: Date) =>
  db.batch([
    db
      .prepare("INSERT INTO jobs (id, kind, state, cause, input, created_at, updated_at) VALUES (?1, ?2, 'attente', ?3, ?4, ?5, ?5)")
      .bind(crypto.randomUUID(), kind, cause, input, now.toISOString()),
  ]);

function params(job: Job): Anthropic.Messages.MessageCreateParamsNonStreaming {
  const w = WRITERS[job.kind];
  return {
    model: WRITER.model,
    max_tokens: MAX_TOKENS,
    system: w.system,
    output_config: { effort: w.effort, format: { type: "json_schema", schema: w.schema } },
    messages: [
      { role: "user", content: job.input! },
      ...(job.paused ? [{ role: "assistant" as const, content: JSON.parse(job.paused) as Anthropic.Messages.ContentBlockParam[] }] : []),
    ],
    ...(w.domains
      ? {
          tools: [
            {
              type: "web_search_20260318",
              name: "web_search",
              max_uses: w.searches ?? 5,
              allowed_domains: [...w.domains],
              // Appel direct : les pages lues figurent dans la réponse, et servent à vérifier les sources.
              allowed_callers: ["direct"],
              user_location: { type: "approximate", country: "FR", timezone: "Europe/Paris" },
            },
          ],
        }
      : {}),
  };
}

/** Jamais le contenu de la demande ou de la réponse : seulement la nature de la panne. */
function explain(error: unknown): string {
  if (error instanceof InvalidAnswer) return `Réponse rejetée : ${error.message}`;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return "Anthropic refuse la clé de MTM";
  if (error instanceof Anthropic.PaymentRequiredError) return "Crédits Anthropic épuisés ou pas encore activés";
  if (error instanceof Anthropic.APIError) return `Anthropic a répondu ${error.status ?? "sans statut"} (${error.type ?? error.name})`;
  return error instanceof Error ? error.name : "Erreur inconnue";
}

async function fail(db: D1Database, job: Job, error: unknown, now: Date) {
  const reason = explain(error);
  console.error("Conseils", job.kind, reason);
  await db.batch([
    db
      .prepare(
        `UPDATE jobs SET attempts = attempts + 1, state = CASE WHEN attempts + 1 >= ?3 THEN 'échec' ELSE 'attente' END,
         batch_id = NULL, paused = NULL, error = ?2, updated_at = ?4 WHERE id = ?1`,
      )
      .bind(job.id, reason, MAX_ATTEMPTS, now.toISOString()),
  ]);
}

/** Ce que les demandes du mois ont déjà coûté, essais ratés compris. */
async function spent(db: D1Database, now: Date) {
  const { results } = (await db.batch<{ usage: string }>([db.prepare("SELECT usage FROM jobs WHERE usage IS NOT NULL AND substr(created_at, 1, 7) = ?1").bind(now.toISOString().slice(0, 7))]))[0]!;
  return results.reduce((sum, r) => sum + batchCost(JSON.parse(r.usage) as Usage), 0);
}

/** Dépose les demandes en attente. Chacune est réservée d'abord : deux passages simultanés ne la déposent pas deux fois. */
export async function submit(db: D1Database, client: Anthropic, now: Date) {
  if ((await spent(db, now)) >= MONTHLY_CAP) {
    await db.batch([db.prepare("UPDATE jobs SET error = 'Plafond de dépense du mois atteint, reprise le mois prochain' WHERE state = 'attente'")]);
    return;
  }
  const [claimed] = await db.batch<Job>([
    db
      .prepare("UPDATE jobs SET state = 'envoi', updated_at = ?1 WHERE state = 'attente' OR (state = 'envoi' AND updated_at < ?2) RETURNING *")
      .bind(now.toISOString(), new Date(now.getTime() - STUCK_MS).toISOString()),
  ]);
  for (const job of claimed!.results)
    try {
      const batch = await client.messages.batches.create({ requests: [{ custom_id: job.id, params: params(job) }] });
      await db.batch([db.prepare("UPDATE jobs SET state = 'envoyé', error = NULL, batch_id = ?2, updated_at = ?3 WHERE id = ?1").bind(job.id, batch.id, now.toISOString())]);
    } catch (error) {
      await fail(db, job, error, now);
    }
}

const host = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.hostname : "";
  } catch {
    return "";
  }
};
function readPages(content: Anthropic.Messages.ContentBlock[], domains: readonly string[]) {
  const pages = content.flatMap((b) => (b.type === "web_search_tool_result" && Array.isArray(b.content) ? b.content.map((r) => r.url) : []));
  return new Set(pages.filter((url) => domains.some((d) => host(url) === d || host(url).endsWith(`.${d}`))).map(normalUrl));
}

/** Relève les réponses arrivées et n'en garde que les valides. */
export async function collect(db: D1Database, client: Anthropic, now: Date, save: Save) {
  const { results: sent } = (await db.batch<Job>([db.prepare("SELECT * FROM jobs WHERE state = 'envoyé'")]))[0]!;
  for (const job of sent)
    try {
      let result: Anthropic.Messages.MessageBatchResult | undefined;
      try {
        const batch = await client.messages.batches.retrieve(job.batch_id!);
        if (batch.processing_status !== "ended") continue;
        for await (const r of await client.messages.batches.results(job.batch_id!)) if (r.custom_id === job.id) result = r.result;
      } catch (error) {
        // La réponse est déjà payée : une panne de lecture ne la fait pas redemander. Seul un lot disparu est perdu.
        if (error instanceof Anthropic.NotFoundError) throw error;
        await db.batch([db.prepare("UPDATE jobs SET error = ?2 WHERE id = ?1").bind(job.id, explain(error))]);
        continue;
      }
      if (result?.type === "errored") throw new InvalidAnswer(result.error.error.type);
      if (result?.type !== "succeeded") throw new InvalidAnswer(result?.type ?? "réponse absente");

      const { message } = result;
      const before = job.usage ? (JSON.parse(job.usage) as Usage) : { input: 0, output: 0, searches: 0 };
      const usage: Usage = {
        input: before.input + message.usage.input_tokens,
        output: before.output + message.usage.output_tokens,
        searches: before.searches + (message.usage.server_tool_use?.web_search_requests ?? 0),
      };
      await db.batch([db.prepare("UPDATE jobs SET usage = ?2 WHERE id = ?1").bind(job.id, JSON.stringify(usage))]);

      const content = [...(job.paused ? (JSON.parse(job.paused) as Anthropic.Messages.ContentBlock[]) : []), ...message.content];
      if (message.stop_reason === "pause_turn" && job.attempts + 1 < MAX_ATTEMPTS) {
        await db.batch([
          db
            .prepare("UPDATE jobs SET state = 'attente', batch_id = NULL, paused = ?2, attempts = attempts + 1, updated_at = ?3 WHERE id = ?1 AND state = 'envoyé'")
            .bind(job.id, JSON.stringify(content), now.toISOString()),
        ]);
        continue;
      }
      if (message.stop_reason !== "end_turn") throw new InvalidAnswer(`fin « ${message.stop_reason} »`);
      const last = message.content.findLast((b) => b.type === "text");
      let answer: unknown;
      try {
        answer = JSON.parse(last?.text ?? "");
      } catch {
        throw new InvalidAnswer("JSON illisible");
      }
      const writer = WRITERS[job.kind];
      const body = writer.parse(answer, readPages(content, writer.domains ?? []), parisDay(now));
      await db.batch([
        ...(await save(job, body, now)),
        db.prepare("UPDATE jobs SET state = 'fait', error = NULL, paused = NULL, updated_at = ?2 WHERE id = ?1").bind(job.id, now.toISOString()),
      ]);
      // Rien ne sert de laisser la demande chez Anthropic plus longtemps que nécessaire.
      await client.messages.batches.delete(job.batch_id!).catch(() => {});
    } catch (error) {
      await fail(db, job, error, now);
    }
}
