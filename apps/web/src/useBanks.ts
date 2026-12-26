import { BANK_INTERVAL_MS, type BankChoice, type BankStatus } from "@mtm/core";
import { useEffect, useState } from "react";
import { synchronize } from "./store.ts";

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/bank${path}`, {
    redirect: "manual",
    ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Reconnecte-toi, puis réessaie.");
  return (await res.json()) as T;
}
export const fetchChoices = () => api<BankChoice[]>("/choices");
export const startConnection = async (bank: string) => {
  location.assign((await api<{ url: string }>("/connect", { bank })).url);
};

const isDue = (s: BankStatus) => s.connections.some((c) => !c.fetchedAt || Date.now() - Date.parse(c.fetchedAt) > BANK_INTERVAL_MS);

/** État des connexions. Le serveur ne relit une banque que si le dernier relevé est assez ancien. */
export function useBanks(sync: string) {
  const [status, setStatus] = useState<BankStatus | null>(null);
  useEffect(() => {
    if (sync !== "à jour" || status) return;
    let current = true;
    void (async () => {
      const first = await api<BankStatus>("");
      if (current) setStatus(first);
      if (!isDue(first)) return;
      const next = await api<BankStatus>("/refresh", {});
      if (current) setStatus(next);
      await synchronize();
    })().catch((error) => console.warn("Connexions bancaires injoignables", error));
    return () => {
      current = false;
    };
    // Une lecture à l'ouverture suffit.
  }, [sync]);
  const disconnect = async (id: string) => setStatus(await api<BankStatus>("/disconnect", { id }));
  return { status, disconnect };
}
