import { type AdviceBundle, type Fact } from "@mtm/core";
import { readContent } from "./contents.ts";
import type { Env } from "./index.ts";
import { readRates } from "./rates.ts";

/** Une étape en panne n'arrête pas les suivantes : le prochain passage la reprendra. */
async function attempt(name: string, step: () => Promise<void>) {
  try {
    await step();
  } catch (error) {
    console.error("Passage planifié", name, error instanceof Error ? error.message : "erreur inconnue");
  }
}

/** Toutes les demi-heures. Chaque tâche est sans effet si elle est déjà faite. */
export async function tick(env: Env, now: Date, request: typeof fetch = (...args) => fetch(...args)) {
  await attempt("taux", () => readRates(env.DB, request, now));
}

export const readFacts = async (db: D1Database): Promise<Fact[]> => (await readContent<Fact[]>(db, "taux"))?.body ?? [];

export const readBundle = async (env: Env): Promise<AdviceBundle> => ({ facts: await readFacts(env.DB) });
