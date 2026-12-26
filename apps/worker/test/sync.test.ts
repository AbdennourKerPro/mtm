import { type LedgerEvent, PULL_LIMIT, type SyncRequest, type SyncResponse } from "@mtm/core";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index.ts";
import { testDatabase } from "./d1.ts";

const app = createApp();
let base: ReturnType<typeof testDatabase>;
beforeEach(() => {
  base = testDatabase();
});

const deposit = (id: string, amount = "10"): LedgerEvent => ({
  id,
  type: "deposit",
  date: "2026-01-01",
  recordedAt: "2026-01-01T10:00:00.000Z",
  deviceId: "mac",
  payload: { accountId: "pea", currency: "EUR", rate: "1", amount },
});
const post = (body: unknown, origin = "http://localhost") =>
  app.request(
    "http://localhost/api/sync",
    { method: "POST", body: JSON.stringify(body), headers: { origin } },
    { DB: base.db, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", DEV_EMAIL: "moi@example.com" },
  );
const sync = async (r: Partial<SyncRequest>) => {
  const res = await post({ cursor: 0, events: [], documents: [], ...r });
  expect(res.status).toBe(200);
  return (await res.json()) as SyncResponse;
};
const account = (name: string, updatedAt: string) => ({ key: "account:pea", updatedAt, body: { name } });

describe("synchronisation", () => {
  it("transmet à un appareil ce que l'autre a saisi", async () => {
    const mac = await sync({ events: [deposit("a"), deposit("b")] });
    expect(mac.events.map((e) => [e.seq, e.id])).toEqual([[1, "a"], [2, "b"]]);
    const phone = await sync({ events: [deposit("c")] });
    expect(phone.events.map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(phone.events[0]).toMatchObject(deposit("a"));
    const later = await sync({ cursor: mac.cursor });
    expect(later.events.map((e) => e.id)).toEqual(["c"]);
  });

  it("ignore un envoi répété et ne réécrit jamais un événement", async () => {
    await sync({ events: [deposit("a", "10")] });
    const again = await sync({ events: [deposit("a", "999"), deposit("b")] });
    expect(again.events.map((e) => e.id)).toEqual(["a", "b"]);
    expect(again.events[0]!.payload).toMatchObject({ amount: "10" });
    expect(() => base.sqlite.exec("UPDATE events SET type = 'x'")).toThrow(/ajout seul/);
  });

  it("pagine un long journal sans rien perdre", async () => {
    const total = PULL_LIMIT + 50;
    for (let i = 0; i < total; i += 200)
      await sync({ cursor: 1e9, events: Array.from({ length: Math.min(200, total - i) }, (_, n) => deposit(`e${i + n}`)) });
    const first = await sync({});
    expect([first.events.length, first.more]).toEqual([PULL_LIMIT, true]);
    const second = await sync({ cursor: first.cursor });
    expect([second.events.length, second.more]).toEqual([50, false]);
  });

  it("garde le réglage le plus récent, quel que soit l'ordre d'arrivée", async () => {
    await sync({ documents: [account("Nouveau", "2026-02-02T00:00:00Z")] });
    const { documents } = await sync({ documents: [account("Ancien", "2026-01-01T00:00:00Z")] });
    expect(documents).toEqual([account("Nouveau", "2026-02-02T00:00:00.000Z")]);
  });

  it("ramène au présent une horloge en avance", async () => {
    const { documents } = await sync({ documents: [account("Futur", "2999-01-01T00:00:00Z")] });
    expect(Date.parse(documents[0]!.updatedAt)).toBeLessThanOrEqual(Date.now());
  });

  it("refuse tout le lot si un événement est invalide", async () => {
    const res = await post({ cursor: 0, events: [deposit("a"), deposit("b", "-1")], documents: [] });
    expect(res.status).toBe(400);
    expect((await sync({})).events).toEqual([]);
  });

  it("refuse une demande venue d'un autre site ou illisible", async () => {
    expect((await post({ cursor: 0, events: [], documents: [] }, "https://pirate.example")).status).toBe(403);
    expect((await post("n'importe quoi")).status).toBe(400);
  });
});
