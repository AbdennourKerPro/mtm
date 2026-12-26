import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp, type Env } from "../src/index.ts";

const TEAM = "https://equipe.cloudflareaccess.com";
const AUD = "aud-mtm";
let sign: (o?: { aud?: string; iss?: string; exp?: string; email?: string | null }) => Promise<string>;
let signElsewhere: typeof sign;
let app: ReturnType<typeof createApp>;

const db = (works = true) =>
  ({
    prepare: () => ({ first: async () => (works ? null : Promise.reject(new Error("D1"))) }),
  }) as unknown as D1Database;
const env = (extra: Partial<Env> = {}): Env => ({
  DB: db(),
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
  ...extra,
});
const call = (token?: string, e = env(), url = "https://mtm.example/api/session") =>
  app.request(url, { headers: token ? { "cf-access-jwt-assertion": token } : {} }, e);

beforeAll(async () => {
  const signer = (key: CryptoKey): typeof sign =>
    ({ aud = AUD, iss = TEAM, exp = "1h", email = "moi@example.com" } = {}) =>
      new SignJWT(email === null ? {} : { email })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setAudience(aud)
        .setIssuer(iss)
        .setExpirationTime(exp)
        .sign(key);
  const pair = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  sign = signer(pair.privateKey);
  signElsewhere = signer(other.privateKey);
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  app = createApp(createLocalJWKSet({ keys: [jwk] }));
});

describe("accès à l'API", () => {
  it("accepte un jeton Access valide", async () => {
    const res = await call(await sign());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ email: "moi@example.com", database: "ok" });
  });

  it("refuse une requête sans jeton", async () => {
    expect((await call()).status).toBe(401);
  });

  it.each([
    ["une autre application", { aud: "autre" }],
    ["une autre équipe", { iss: "https://pirate.cloudflareaccess.com" }],
    ["une session expirée", { exp: "-1h" }],
    ["un jeton sans adresse", { email: null }],
  ])("refuse %s", async (_, claims) => {
    expect((await call(await sign(claims))).status).toBe(401);
  });

  it("refuse une signature étrangère", async () => {
    expect((await call(await signElsewhere())).status).toBe(401);
  });

  it("refuse tout si la configuration Access manque", async () => {
    expect((await call(await sign(), env({ ACCESS_AUD: "" }))).status).toBe(401);
  });

  it("ignore l'identité de développement hors de localhost", async () => {
    const e = env({ DEV_EMAIL: "dev@example.com" });
    expect((await call(undefined, e)).status).toBe(401);
    expect((await call(undefined, e, "http://localhost:8787/api/session")).status).toBe(200);
  });

  it("protège aussi les adresses inconnues de l'API", async () => {
    expect((await call(undefined, env(), "https://mtm.example/api/rien")).status).toBe(401);
  });

  it("signale une base indisponible sans tomber", async () => {
    const res = await call(await sign(), env({ DB: db(false) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ database: "indisponible" });
  });

  it("ramène à l'application après reconnexion", async () => {
    const res = await call(await sign(), env(), "https://mtm.example/api/reconnect");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
  });
});
