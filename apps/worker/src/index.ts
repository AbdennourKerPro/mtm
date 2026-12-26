import { InvalidEvent, type Session } from "@mtm/core";
import { Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { authenticate, type Identity } from "./access.ts";
import { parseSyncRequest, sync } from "./sync.ts";

export interface Env {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  /** Développement local seulement (.dev.vars) : identité simulée, ignorée hors de localhost. */
  DEV_EMAIL?: string;
}

export function createApp(keys?: JWTVerifyGetKey) {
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
    // Une page étrangère ne peut pas écrire : le navigateur annonce toujours l'origine d'un POST.
    if (c.req.header("origin") !== new URL(c.req.url).origin) return c.json({ error: "Origine refusée" }, 403);
    try {
      const request = parseSyncRequest(await c.req.json().catch(() => null));
      return c.json(await sync(c.env.DB, request, new Date()));
    } catch (error) {
      if (error instanceof InvalidEvent) return c.json({ error: error.message }, 400);
      console.error("Synchronisation impossible", error);
      return c.json({ error: "Synchronisation impossible" }, 500);
    }
  });

  // Le service worker laisse passer cette adresse jusqu'au réseau : Access affiche
  // alors sa page de connexion, puis ramène ici, puis dans l'application.
  app.get("/api/reconnect", (c) => c.redirect("/"));

  app.notFound((c) => c.json({ error: "Adresse inconnue" }, 404));
  return app;
}

export default createApp();
