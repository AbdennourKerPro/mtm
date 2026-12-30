-- Mouvements bancaires, lus seulement si la personne l'accepte. Rien ici ne part chez Claude.
ALTER TABLE bank_requests ADD COLUMN moves INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bank_connections ADD COLUMN moves INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bank_connections ADD COLUMN moves_tried_at TEXT;
-- Dernière lecture réussie.
ALTER TABLE bank_connections ADD COLUMN moves_at TEXT;

CREATE TABLE transactions (
  account TEXT NOT NULL,
  id      TEXT NOT NULL,
  day     TEXT NOT NULL,
  -- En euros, négatif pour une sortie.
  amount  TEXT NOT NULL,
  label   TEXT NOT NULL,
  party   TEXT,
  PRIMARY KEY (account, id)
) WITHOUT ROWID;
CREATE INDEX transactions_by_day ON transactions (day);
