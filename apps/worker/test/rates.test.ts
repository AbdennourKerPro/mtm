import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type Env } from "../src/index.ts";
import { tick } from "../src/schedule.ts";
import { testDatabase } from "./d1.ts";

let base: ReturnType<typeof testDatabase>;
let env: Env;
let rates: { livret: string; period: string; down: boolean };
let calls: string[];
const request = (async (url: string) => {
  calls.push(String(url));
  if (String(url).includes("ecb.europa.eu")) return rates.down ? new Response("", { status: 503 }) : new Response("KEY,TIME_PERIOD,OBS_VALUE\nFM,2026-12-27,2.75\n");
  const values = String(url).includes("l23frla") ? rates.livret : "2.50,2.50";
  return Response.json({ metas: { custom: { series_last_two_obs_values: values, series_last_time_period_date: rates.period } } });
}) as unknown as typeof fetch;
const facts = async () => {
  const res = await createApp().request("http://localhost/api/advice", {}, env);
  return Object.fromEntries(((await res.json()) as { facts: { id: string }[] }).facts.map((f) => [f.id, f]));
};

beforeEach(() => {
  base = testDatabase();
  env = { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com" };
  rates = { livret: "1.70,1.70", period: "2026-12-31T00:00:00+00:00", down: false };
  calls = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("taux officiels", () => {
  it("les lit une fois par jour, puis repère un changement", async () => {
    await tick(env, new Date("2026-12-28T06:00:00Z"), request);
    await tick(env, new Date("2026-12-28T06:30:00Z"), request);
    expect(calls).toHaveLength(3);
    expect(await facts()).toMatchObject({ livretATaux: { value: 1.7, readOn: "2026-12-28" }, lepTaux: { value: 2.5 }, bceDepot: { value: 2.75 } });
    rates = { ...rates, livret: "1.70,1.50", period: "2027-02-28T00:00:00+00:00" };
    await tick(env, new Date("2027-02-01T06:00:00Z"), request);
    expect((await facts()).livretATaux).toMatchObject({ value: 1.5, previous: 1.7, changedOn: "2027-02-01" });
  });
  it("n'applique pas un taux publié à l'avance", async () => {
    rates = { ...rates, livret: "1.70,1.50", period: "2027-02-28T00:00:00+00:00" };
    await tick(env, new Date("2027-01-28T06:00:00Z"), request);
    expect((await facts()).livretATaux).toMatchObject({ value: 1.7 });
  });
  it("garde les autres taux quand une source est en panne, et la relit au passage suivant", async () => {
    rates.down = true;
    await tick(env, new Date("2026-12-28T06:00:00Z"), request);
    expect(Object.keys(await facts()).sort()).toEqual(["lepTaux", "livretATaux"]);
    rates.down = false;
    calls = [];
    await tick(env, new Date("2026-12-28T06:30:00Z"), request);
    expect(calls).toHaveLength(1);
    expect(await facts()).toHaveProperty("bceDepot");
  });
});
