import type { Session } from "@mtm/core";
import { useCallback, useEffect, useState } from "react";

export type SessionState =
  | { status: "chargement" }
  | { status: "connecté"; session: Session }
  | { status: "expiré" }
  | { status: "hors connexion" }
  | { status: "erreur" };

export async function fetchSession(): Promise<SessionState> {
  try {
    // Quand la session Access a expiré, la réponse est une redirection vers la page de connexion.
    // On la détecte au lieu de la suivre : le navigateur bloquerait l'appel sans explication.
    const res = await fetch("/api/session", { redirect: "manual" });
    if (res.type === "opaqueredirect" || res.status === 401) return { status: "expiré" };
    if (!res.ok) return { status: "erreur" };
    return { status: "connecté", session: (await res.json()) as Session };
  } catch {
    return { status: "hors connexion" };
  }
}

export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "chargement" });
  const refresh = useCallback(() => void fetchSession().then(setState), []);

  useEffect(() => {
    refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { state, refresh };
}
