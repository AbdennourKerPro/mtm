-- Ce que le serveur prépare à l'avance. Rien ici n'est une source de vérité : tout peut être refait.
-- Cours de clôture en euros.
CREATE TABLE prices (
  asset TEXT NOT NULL,
  day   TEXT NOT NULL,
  open  REAL NOT NULL,
  high  REAL NOT NULL,
  low   REAL NOT NULL,
  close REAL NOT NULL,
  PRIMARY KEY (asset, day)
) WITHOUT ROWID;

-- Demandes à Claude, déposées puis relevées par le passage planifié.
CREATE TABLE jobs (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,
  -- attente, envoi, envoyé, fait, échec
  state      TEXT NOT NULL,
  -- Ce qui a déclenché la demande : une nouvelle empreinte en déclenche une autre.
  cause      TEXT NOT NULL,
  batch_id   TEXT,
  input      TEXT,
  -- Réponse interrompue à reprendre telle quelle.
  paused     TEXT CHECK (paused IS NULL OR json_valid(paused)),
  attempts   INTEGER NOT NULL DEFAULT 0,
  error      TEXT,
  usage      TEXT CHECK (usage IS NULL OR json_valid(usage)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX jobs_by_kind ON jobs (kind, created_at);

-- La dernière version valide de chaque contenu.
CREATE TABLE advice (
  kind       TEXT PRIMARY KEY,
  written_at TEXT NOT NULL,
  body       TEXT NOT NULL CHECK (json_valid(body)),
  input      TEXT
);
