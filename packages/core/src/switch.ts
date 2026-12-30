import type { BankConnection } from "./bank.ts";
import { type Account, isSavings, type Portfolio } from "./portfolio.ts";

/** Ce que MTM ne peut pas constater : la personne le coche. */
export const SWITCH_TASKS = ["mouvements", "epargne"] as const;
export type SwitchTask = (typeof SWITCH_TASKS)[number];
export type SwitchStepId = "connecter" | SwitchTask | "vider" | "arreter";

/** Changement de banque en cours. Réglage synchronisé, sous la clé « changement ». */
export interface BankSwitch {
  from: string;
  to: string;
  /** Comptes de l'ancienne banque au départ : ils restent connus si elle est déconnectée avant la fin. */
  accounts: string[];
  done: SwitchTask[];
}
export interface SwitchStep {
  id: SwitchStepId;
  done: boolean;
}

/** Null si aucun changement n'est en cours, ou si le réglage est illisible. */
export function bankSwitch(body: unknown): BankSwitch | null {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (typeof b.from !== "string" || typeof b.to !== "string" || !b.from || !b.to) return null;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { from: b.from, to: b.to, accounts: strings(b.accounts), done: SWITCH_TASKS.filter((t) => strings(b.done).includes(t)) };
}

/** Où en est le changement. La connexion et le compte vidé se lisent dans les comptes, le reste se coche. */
export function switchSteps(s: BankSwitch, connections: BankConnection[], accounts: Account[], portfolio: Portfolio): SwitchStep[] {
  const arrived = connections.find((c) => c.bank === s.to);
  const old = new Set(s.accounts);
  const left = accounts.filter((a) => old.has(a.id));
  const empty = left.every((a) => portfolio.balances.has(a.id) && portfolio.accounts.get(a.id)!.cash.isZero());
  const savings = accounts.some((a) => isSavings(a.envelope) && !arrived?.accounts.includes(a.id));
  return [
    { id: "connecter", done: arrived !== undefined },
    { id: "mouvements", done: s.done.includes("mouvements") },
    ...(savings || s.done.includes("epargne") ? [{ id: "epargne" as const, done: s.done.includes("epargne") }] : []),
    { id: "vider", done: empty },
    { id: "arreter", done: false },
  ];
}
