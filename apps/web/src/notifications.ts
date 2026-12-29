import { useEffect, useState } from "react";
import { go } from "./router.ts";

/** Une notification touchée ramène dans la fenêtre déjà ouverte, sans la recharger. */
navigator.serviceWorker?.addEventListener("message", (e: MessageEvent<{ open?: unknown }>) => {
  const path = e.data?.open;
  if (typeof path === "string" && path.startsWith("/") && path !== location.pathname) go(path);
});

const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/push${path}`, {
    redirect: "manual",
    ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => {
    throw new Error("Tu es hors connexion. Réessaie quand le réseau sera revenu.");
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Reconnecte-toi, puis réessaie.");
  return (await res.json()) as T;
}
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

export type PushState = "inconnu" | "impossible" | "refusé" | "éteint" | "allumé";
/** Les notifications de cet appareil. La permission n'est demandée qu'au clic. */
export function useNotifications() {
  const [state, setState] = useState<PushState>("inconnu");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!supported) return setState("impossible");
    if (Notification.permission === "denied") return setState("refusé");
    void current().then((s) => setState(s ? "allumé" : "éteint"));
  }, []);

  const run = (step: () => Promise<PushState>) => async () => {
    setBusy(true);
    setError(null);
    try {
      setState(await step());
    } catch (e) {
      setError(e instanceof Error && e.name === "Error" ? e.message : "Ton navigateur n’a pas pu activer les notifications. Recharge la page, puis réessaie.");
    }
    setBusy(false);
  };
  const enable = run(async () => {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission === "denied" ? "refusé" : "éteint";
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) throw new Error("MTM finit de s’installer sur cet appareil. Recharge la page, puis réessaie.");
    const { key } = await api<{ key: string }>("/key");
    // Un ancien abonnement peut être lié à une autre clé : on repart de zéro.
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    try {
      await api("/subscribe", subscription.toJSON());
    } catch (e) {
      await subscription.unsubscribe();
      throw e;
    }
    return "allumé";
  });
  const disable = run(async () => {
    const subscription = await current();
    if (subscription) {
      await api("/unsubscribe", { endpoint: subscription.endpoint });
      await subscription.unsubscribe();
    }
    return "éteint";
  });
  return { state, error, busy, enable, disable };
}
