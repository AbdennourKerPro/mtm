import { type AssistantStatus, type BankStatus, InvalidEvent, securityOf, type Session } from "@mtm/core";
import { Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { authenticate, type Identity } from "./access.ts";
import { answer, InvalidQuestion, parseConversation } from "./assistant.ts";
import { bankClient, BankError, type BankSecrets, complete, connect, disconnect, listBanks, listConnections, refresh } from "./bank.ts";
import { readMoves } from "./moves.ts";
import { lookUp, PriceError } from "./prices.ts";
import { assistantContext, readBundle, refreshAdvice, RefreshRefused, tick } from "./schedule.ts";
import { InvalidSubscription, parseSubscription, vapid } from "./push.ts";
import { parseSyncRequest, sync } from "./sync.ts";
import { markRead, notify, subscribe, unsubscribe } from "./watch.ts";

export interface Env extends BankSecrets {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  /** Développement local seulement (.dev.vars) : identité simulée, ignorée hors de localhost. */
  DEV_EMAIL?: string;
  /** Clé Claude de l'assistant. Sans elle, l'écran explique comment l'ajouter. */
  ANTHROPIC_API_KEY?: string;
  /** Cours de Bourse de la simulation. */
  EODHD_API_KEY?: string;
}

export function createApp(keys?: JWTVerifyGetKey, request?: typeof fetch) {
  const app = new Hono<{ Bindings: Env; Variables: { identity: Identity } }>();

  app.use("/api/*", async (c, next) => {
    const isLocal = new URL(c.req.url).hostname === "localhost";
    const identity =
      isLocal && c.env.DEV_EMAIL
        ? { email: c.env.DEV_EMAIL, expiresAt: Math.floor(Date.now() / 1000) + 3600 }
        : await authenticate(
            c.req.header("cf-access-jwt-assertion"),
            { teamDomain: c.env.ACCESS_TEAM_DOMAIN, audience: c.env.ACCESS_AUD },
            keys,
          );
    if (!identity) return c.json({ error: "Connexion requise" }, 401);
    // Une page étrangère ne peut pas écrire : le navigateur annonce toujours l'origine d'un POST.
    if (c.req.method !== "GET" && c.req.header("origin") !== new URL(c.req.url).origin) return c.json({ error: "Origine refusée" }, 403);
    c.set("identity", identity);
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.get("/api/session", async (c) => {
    let database: Session["database"] = "ok";
    try {
      await c.env.DB.prepare("SELECT seq FROM events LIMIT 1").first();
    } catch (error) {
      console.error("D1 ne répond pas", error);
      database = "indisponible";
    }
    return c.json({ ...c.get("identity"), database } satisfies Session);
  });

  app.post("/api/sync", async (c) => {
    try {
      const request = parseSyncRequest(await c.req.json().catch(() => null));
      return c.json(await sync(c.env.DB, request, new Date()));
    } catch (error) {
      if (error instanceof InvalidEvent) return c.json({ error: error.message }, 400);
      console.error("Synchronisation impossible", error);
      return c.json({ error: "Synchronisation impossible" }, 500);
    }
  });

  const callback = (url: string) => new URL("/api/bank/callback", url).href;
  const status = async (env: Env, url: string): Promise<BankStatus> => ({
    configured: Boolean(env.ENABLE_BANKING_APP_ID && env.ENABLE_BANKING_KEY),
    callback: callback(url),
    connections: await listConnections(env.DB),
  });
  const bankFailure = (error: unknown) => {
    console.error("Connexion bancaire", error);
    // 401 et 403 viennent presque toujours d'un identifiant ou d'une clé mal copiés.
    const refused = error instanceof BankError && (error.status === 401 || error.status === 403);
    return refused ? "Enable Banking refuse l’identifiant ou la clé de MTM." : "Enable Banking ne répond pas comme prévu.";
  };

  app.get("/api/bank", async (c) => c.json(await status(c.env, c.req.url)));

  app.get("/api/bank/choices", async (c) => {
    try {
      const call = bankClient(c.env, request);
      return call ? c.json(await listBanks(call)) : c.json({ error: "Connexion bancaire non configurée" }, 409);
    } catch (error) {
      return c.json({ error: bankFailure(error) }, 502);
    }
  });

  app.post("/api/bank/connect", async (c) => {
    try {
      const call = bankClient(c.env, request);
      if (!call) return c.json({ error: "Connexion bancaire non configurée" }, 409);
      const { bank, moves } = await c.req.json<{ bank?: unknown; moves?: unknown }>();
      return c.json({ url: await connect(c.env.DB, call, String(bank), moves === true, callback(c.req.url), new Date()) });
    } catch (error) {
      return c.json({ error: bankFailure(error) }, 502);
    }
  });

  app.get("/api/bank/callback", async (c) => {
    const { state, code } = c.req.query();
    if (!state || !code) return c.redirect("/comptes?banque=refus");
    try {
      const call = bankClient(c.env, request);
      if (!call) return c.redirect("/comptes?banque=erreur");
      await complete(c.env.DB, call, state, code, new Date());
      return c.redirect("/comptes?banque=ok");
    } catch (error) {
      bankFailure(error);
      return c.redirect("/comptes?banque=erreur");
    }
  });

  app.post("/api/bank/refresh", async (c) => {
    try {
      const call = bankClient(c.env, request);
      if (call) {
        await refresh(c.env.DB, call, c.req.raw.headers, new Date(), request);
        await readMoves(c.env.DB, call, c.req.raw.headers, new Date());
      }
      return c.json(await status(c.env, c.req.url));
    } catch (error) {
      return c.json({ error: bankFailure(error) }, 502);
    }
  });

  app.post("/api/bank/disconnect", async (c) => {
    try {
      const call = bankClient(c.env, request);
      if (!call) return c.json({ error: "Connexion bancaire non configurée" }, 409);
      const { id } = await c.req.json<{ id?: unknown }>();
      await disconnect(c.env.DB, call, String(id));
      return c.json(await status(c.env, c.req.url));
    } catch (error) {
      return c.json({ error: bankFailure(error) }, 502);
    }
  });

  app.get("/api/assistant", async (c) =>
    c.json({ configured: Boolean(c.env.ANTHROPIC_API_KEY), situation: (await assistantContext(c.env.DB, new Date())).text } satisfies AssistantStatus),
  );

  app.post("/api/assistant", async (c) => {
    if (!c.env.ANTHROPIC_API_KEY) return c.json({ error: "Assistant non configuré" }, 409);
    try {
      const conversation = parseConversation(await c.req.json().catch(() => null));
      const { text, rules } = await assistantContext(c.env.DB, new Date());
      const body = answer(c.env.ANTHROPIC_API_KEY, conversation, text, rules, request);
      return c.body(body, 200, { "Content-Type": "application/x-ndjson; charset=utf-8" });
    } catch (error) {
      if (error instanceof InvalidQuestion) return c.json({ error: error.message }, 400);
      throw error;
    }
  });

  app.get("/api/advice", async (c) => c.json(await readBundle(c.env)));

  app.post("/api/advice/refresh", async (c) => {
    try {
      await refreshAdvice(c.env, new Date(), request);
    } catch (error) {
      if (error instanceof RefreshRefused) return c.json({ error: error.message }, 409);
      throw error;
    }
    return c.json(await readBundle(c.env));
  });

  app.post("/api/signals/read", async (c) => {
    const { keys } = ((await c.req.json().catch(() => null)) ?? {}) as { keys?: unknown };
    if (!Array.isArray(keys) || keys.length > 100 || !keys.every((k) => typeof k === "string")) return c.json({ error: "Liste invalide" }, 400);
    await markRead(c.env.DB, keys, new Date());
    return c.json({ ok: true });
  });

  app.get("/api/push/key", async (c) => c.json({ key: (await vapid(c.env.DB, new Date())).publicKey }));

  app.post("/api/push/subscribe", async (c) => {
    try {
      const subscription = parseSubscription(await c.req.json().catch(() => null));
      const now = new Date();
      await subscribe(c.env.DB, subscription, now);
      // Une première notification prouve tout de suite que le chemin marche.
      const message = { title: "Les notifications marchent", text: "MTM te préviendra ici quand un geste est utile, une fois par jour au plus.", link: "/reglages", key: "bienvenue" };
      const received = await notify(c.env.DB, [subscription], message, false, request ?? ((...args) => fetch(...args)), now);
      if (received) return c.json({ ok: true });
      await unsubscribe(c.env.DB, subscription.endpoint);
      return c.json({ error: "Le service de notification de ton navigateur n’a pas accepté l’envoi. Réessaie dans quelques minutes." }, 502);
    } catch (error) {
      if (error instanceof InvalidSubscription) return c.json({ error: error.message }, 400);
      throw error;
    }
  });

  app.post("/api/push/unsubscribe", async (c) => {
    const { endpoint } = ((await c.req.json().catch(() => null)) ?? {}) as { endpoint?: unknown };
    await unsubscribe(c.env.DB, String(endpoint));
    return c.json({ ok: true });
  });

  app.get("/api/prices/:asset", async (c) => {
    const asset = c.req.param("asset");
    if (!securityOf(asset)) return c.json({ error: "Titre inconnu" }, 404);
    if (!c.env.EODHD_API_KEY) return c.json({ error: "La clé des cours de Bourse n’est pas en place." }, 409);
    try {
      return c.json(await lookUp(c.env.DB, c.env.EODHD_API_KEY, request ?? ((...args) => fetch(...args)), asset, new Date()));
    } catch (error) {
      if (error instanceof PriceError) return c.json({ error: `${error.message}.` }, 502);
      throw error;
    }
  });

  // Le service worker laisse passer cette adresse jusqu'au réseau : Access affiche
  // alors sa page de connexion, puis ramène ici, puis dans l'application.
  app.get("/api/reconnect", (c) => c.redirect("/"));

  app.notFound((c) => c.json({ error: "Adresse inconnue" }, 404));
  return app;
}

const app = createApp();
export default {
  fetch: app.fetch,
  scheduled: (_, env, ctx) => ctx.waitUntil(tick(env, new Date())),
} satisfies ExportedHandler<Env>;
