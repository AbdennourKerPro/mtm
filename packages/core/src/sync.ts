import type { LedgerEvent } from "./events.ts";

/** Réponse de GET /api/session : qui est connecté, et la base répond-elle ? */
export interface Session {
  email: string;
  /** Fin de la session Access, en secondes Unix. */
  expiresAt: number;
  database: "ok" | "indisponible";
}

/** Réglage synchronisé : la dernière écriture gagne. */
export interface SettingsDocument {
  key: string;
  updatedAt: string;
  body: unknown;
}
export type StoredEvent = LedgerEvent & { seq: number };

export const PUSH_LIMIT = 200;
export const PULL_LIMIT = 500;

/** POST /api/sync : l'appareil envoie ses nouveautés et le dernier numéro qu'il connaît. */
export interface SyncRequest {
  cursor: number;
  events: LedgerEvent[];
  documents: SettingsDocument[];
}
export interface SyncResponse {
  cursor: number;
  events: StoredEvent[];
  /** Vrai s'il reste des événements à récupérer. */
  more: boolean;
  documents: SettingsDocument[];
}
