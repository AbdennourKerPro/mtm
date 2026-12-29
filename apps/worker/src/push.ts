import { importJWK, type JWK, SignJWT } from "jose";
import { readContent } from "./contents.ts";

/**
 * Notifications Web Push : le contenu est chiffré pour l'appareil (RFC 8291),
 * et la demande est signée par MTM (RFC 8292). Aucun service payant, aucune clé à coller.
 */
const CONTACT = "https://mtm.abdennour.tech";
type Bytes = Uint8Array<ArrayBuffer>;
const encode = (text: string) => new TextEncoder().encode(text) as Bytes;
const join = (...parts: Bytes[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
export const toBase64Url = (bytes: Bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
export const fromBase64Url = (text: string): Bytes => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export class InvalidSubscription extends Error {}
/** Forme envoyée par le navigateur : PushSubscription.toJSON(). */
export function parseSubscription(input: unknown): Subscription {
  const { endpoint, keys } = (input && typeof input === "object" ? input : {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const { p256dh, auth } = keys ?? {};
  const isKey = (v: unknown, length: number): v is string => typeof v === "string" && /^[\w-]+$/.test(v) && fromBase64Url(v).length === length;
  if (typeof endpoint !== "string" || endpoint.length > 1000 || !URL.canParse(endpoint) || new URL(endpoint).protocol !== "https:") throw new InvalidSubscription("Adresse de notification invalide");
  if (!isKey(p256dh, 65) || !isKey(auth, 16)) throw new InvalidSubscription("Clés de notification invalides");
  return { endpoint, p256dh, auth };
}

const EC = { name: "ECDH", namedCurve: "P-256" } as const;
type Pair = { privateKey: CryptoKey; publicKey: CryptoKey };
async function derive(salt: Bytes, secret: Bytes, info: Bytes, length: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** Une paire de clés et un sel neufs à chaque envoi. `fixed` ne sert qu'à rejouer l'exemple de la norme. */
export async function encrypt(text: string, to: Pick<Subscription, "p256dh" | "auth">, fixed?: { pair: Pair; salt: Bytes }): Promise<Bytes> {
  const pair = fixed?.pair ?? ((await crypto.subtle.generateKey(EC, true, ["deriveBits"])) as Pair);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const device = fromBase64Url(to.p256dh);
  const own = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  // Les types de Cloudflare nomment ce champ « $public » ; la norme et le moteur attendent « public ».
  const algorithm = { name: "ECDH", public: await crypto.subtle.importKey("raw", device, EC, false, []) } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0];
  const shared = new Uint8Array(await crypto.subtle.deriveBits(algorithm, pair.privateKey, 256));
  const secret = await derive(fromBase64Url(to.auth), shared, join(encode("WebPush: info\0"), device, own), 32);
  const key = await crypto.subtle.importKey("raw", await derive(salt, secret, encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await derive(salt, secret, encode("Content-Encoding: nonce\0"), 12);
  // Un seul bloc, terminé par 0x02.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, own.length]), own, sealed);
}

interface Vapid {
  jwk: JWK;
  publicKey: string;
}
/** La paire de clés de MTM, créée au premier besoin. Aucune route ne renvoie la clé privée. */
export async function vapid(db: D1Database, now: Date): Promise<Vapid> {
  const known = await readContent<Vapid>(db, "vapid");
  if (known) return known.body;
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as Pair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JWK;
  const publicKey = toBase64Url(new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer));
  // Deux demandes simultanées gardent la même paire : la première écrite.
  await db.batch([db.prepare("INSERT INTO advice (kind, written_at, body) VALUES ('vapid', ?1, ?2) ON CONFLICT (kind) DO NOTHING").bind(now.toISOString(), JSON.stringify({ jwk, publicKey }))]);
  return (await readContent<Vapid>(db, "vapid"))!.body;
}

export interface PushMessage {
  title: string;
  text: string;
  link: string;
  key: string;
}
export type PushResult = "reçue" | "abonnement fini" | "échec";
export async function push(keys: Vapid, to: Subscription, message: PushMessage, urgent: boolean, request: typeof fetch, now: Date): Promise<PushResult> {
  const token = await new SignJWT({ sub: CONTACT })
    .setProtectedHeader({ alg: "ES256", typ: "JWT" })
    .setAudience(new URL(to.endpoint).origin)
    .setExpirationTime(Math.floor(now.getTime() / 1000) + 12 * 3600)
    .sign(await importJWK({ kty: keys.jwk.kty!, crv: keys.jwk.crv!, x: keys.jwk.x!, y: keys.jwk.y!, d: keys.jwk.d! }, "ES256"));
  const res = await request(to.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${token}, k=${keys.publicKey}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: urgent ? "high" : "normal",
    },
    body: await encrypt(JSON.stringify(message), to),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (res?.ok) return "reçue";
  if (res?.status === 404 || res?.status === 410) return "abonnement fini";
  // L'adresse identifie l'appareil : elle ne va pas dans les journaux.
  console.error("Notification refusée", res?.status ?? "pas de réponse");
  return "échec";
}
