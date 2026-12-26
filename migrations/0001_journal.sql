-- Le journal : événements en ajout seul, seule source de vérité.
-- seq est attribué par le serveur et sert de curseur de synchronisation.
CREATE TABLE events (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  id          TEXT NOT NULL UNIQUE,
  type        TEXT NOT NULL,
  occurred_on TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  device_id   TEXT NOT NULL,
  payload     TEXT NOT NULL CHECK (json_valid(payload))
);

-- Une correction est un nouvel événement : la base refuse toute réécriture.
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'Le journal est en ajout seul');
END;

CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'Le journal est en ajout seul');
END;

-- Réglages versionnés (profil, cibles, règles) : la dernière écriture gagne.
CREATE TABLE documents (
  key        TEXT PRIMARY KEY,
  version    INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  body       TEXT NOT NULL CHECK (json_valid(body))
);
