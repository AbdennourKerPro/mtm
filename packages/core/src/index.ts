/** Réponse de GET /api/session : qui est connecté, et la base répond-elle ? */
export interface Session {
  email: string;
  /** Fin de la session Access, en secondes Unix. */
  expiresAt: number;
  database: "ok" | "indisponible";
}
