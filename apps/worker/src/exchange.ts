import { type Exchange, parseExchange } from "@mtm/core";
import { readContent, writeContent } from "./contents.ts";

const DAILY = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
/** La BCE publie une fois par jour ouvré, vers 16 h. */
const FRESH_MS = 6 * 3600 * 1000;

/** Cours de référence de la BCE. Si elle ne répond pas, le dernier relevé sert encore. */
export async function readExchange(db: D1Database, request: typeof fetch, now: Date): Promise<Exchange | null> {
  const known = await readContent<Exchange>(db, "changes");
  if (known && now.getTime() - Date.parse(known.writtenAt) < FRESH_MS) return known.body;
  try {
    const res = await request(DAILY, { signal: AbortSignal.timeout(15_000) });
    const fresh = res.ok ? parseExchange(await res.text()) : null;
    if (!fresh) throw new Error(`réponse ${res.status} inattendue`);
    await writeContent(db, "changes", fresh, now).run();
    return fresh;
  } catch (error) {
    console.error("Cours des devises", error instanceof Error ? error.message : "erreur inconnue");
    return known?.body ?? null;
  }
}
