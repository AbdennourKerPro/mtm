/** Connexions bancaires en lecture seule, telles que l'API les présente à l'application. */
export interface BankConnection {
  id: string;
  bank: string;
  /** Fin de l'accord donné à la banque, ISO 8601. */
  validUntil: string;
  /** Dernière lecture réussie des soldes. */
  fetchedAt: string | null;
  error: "expiré" | "limite" | "échec" | null;
  /** Identifiants MTM des comptes lus. */
  accounts: string[];
  /** Comptes laissés de côté : code d'une devise sans cours connu, ou « carte » et « crédit ». */
  skipped: string[];
  /** La personne a accepté que MTM lise aussi ses mouvements. */
  moves: boolean;
  /** Dernière lecture réussie des mouvements. */
  movesAt: string | null;
}
export interface BankStatus {
  /** Faux tant que les deux secrets du Worker manquent. */
  configured: boolean;
  /** Adresse de retour à déclarer chez Enable Banking. */
  callback: string;
  connections: BankConnection[];
}
export interface BankChoice {
  name: string;
  beta: boolean;
}
/** Appareil fictif qui signe les soldes relevés automatiquement. */
export const BANK_DEVICE = "banque";
/** Les banques limitent les lectures : pas plus d'une toutes les six heures. */
export const BANK_INTERVAL_MS = 6 * 3600 * 1000;
