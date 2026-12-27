import { type Fact, type FactId, mergeFacts } from "@mtm/core";
import { parisDay, readContent, writeContent } from "./contents.ts";

const WEBSTAT = "https://webstat.banque-france.fr";
const DEPOSIT = "https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?lastNObservations=1&format=csvdata";

/** Une série mensuelle de la Banque de France. Ses deux dernières valeurs sont données de la plus ancienne à la plus récente. */
async function webstat(request: typeof fetch, series: string, today: string) {
  const res = await request(`${WEBSTAT}/api/explore/v2.1/catalog/datasets/${series.toLowerCase().replaceAll(".", "-")}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Banque de France ${res.status}`);
  const { metas } = (await res.json()) as { metas: { custom: { series_last_two_obs_values: string; series_last_time_period_date: string } } };
  const [before, last] = metas.custom.series_last_two_obs_values.split(",").map(Number);
  // Un taux peut être publié avant de s'appliquer.
  const upcoming = metas.custom.series_last_time_period_date.slice(0, 7) > today.slice(0, 7);
  return { value: Number(upcoming ? before : last), source: `${WEBSTAT}/fr/catalogue/${series.split(".")[0]}/${series}` };
}

async function deposit(request: typeof fetch) {
  const res = await request(DEPOSIT, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`BCE ${res.status}`);
  const [head, row] = (await res.text()).trim().split("\n");
  const value = row?.split(",")[head!.split(",").indexOf("OBS_VALUE")];
  return { value: value ? Number(value) : Number.NaN, source: "https://data.ecb.europa.eu/data/datasets/FM/FM.D.U2.EUR.4F.KR.DFR.LEV" };
}

/** Une fois par jour, directement à la source. Une source en panne n'empêche pas de lire les autres. */
export async function readRates(db: D1Database, request: typeof fetch, now: Date): Promise<void> {
  const today = parisDay(now);
  const known = (await readContent<Fact[]>(db, "taux"))?.body ?? [];
  const missing = (id: FactId) => known.find((f) => f.id === id)?.readOn !== today;
  const sources: [FactId, () => Promise<{ value: number; source: string }>][] = [
    ["livretATaux", () => webstat(request, "MIR1.M.FR.B.L23FRLA.D.R.A.2230U6.EUR.O", today)],
    ["lepTaux", () => webstat(request, "MIR1.M.FR.B.L23FRLP.H.R.A.2250U6.EUR.O", today)],
    ["bceDepot", () => deposit(request)],
  ];
  const results = await Promise.allSettled(sources.filter(([id]) => missing(id)).map(async ([id, read]): Promise<Fact> => ({ id, ...(await read()), readOn: today })));
  const fresh = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  for (const r of results) if (r.status === "rejected") console.error("Taux", r.reason instanceof Error ? r.reason.message : "erreur inconnue");
  if (fresh.length > 0) await writeContent(db, "taux", mergeFacts(known, fresh), now).run();
}
