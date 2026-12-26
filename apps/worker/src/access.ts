import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface Identity {
  email: string;
  expiresAt: number;
}

export interface AccessConfig {
  teamDomain: string;
  audience: string;
}

const remoteKeys = new Map<string, JWTVerifyGetKey>();

function keysFor(teamDomain: string): JWTVerifyGetKey {
  let keys = remoteKeys.get(teamDomain);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    remoteKeys.set(teamDomain, keys);
  }
  return keys;
}

/**
 * Vérifie le jeton que Cloudflare Access joint à chaque requête.
 * Access filtre déjà en amont ; cette seconde vérification bloque toute requête
 * qui atteindrait le Worker par un autre chemin. En cas de doute, on refuse.
 */
export async function authenticate(
  token: string | undefined,
  { teamDomain, audience }: AccessConfig,
  keys?: JWTVerifyGetKey,
): Promise<Identity | null> {
  if (!token || !teamDomain || !audience) return null;
  try {
    const { payload } = await jwtVerify(token, keys ?? keysFor(teamDomain), {
      issuer: teamDomain,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    if (typeof payload.email !== "string" || !payload.email || !payload.exp) return null;
    return { email: payload.email, expiresAt: payload.exp };
  } catch {
    return null;
  }
}
