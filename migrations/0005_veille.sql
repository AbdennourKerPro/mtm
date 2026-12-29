-- Ce que MTM remarque tout seul. La clé est stable : le même fait n'est enregistré qu'une fois.
CREATE TABLE signals (
  key        TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,
  day        TEXT NOT NULL,
  urgency    TEXT NOT NULL,
  verified   INTEGER NOT NULL,
  data       TEXT NOT NULL CHECK (json_valid(data)),
  -- Déjà vrai au tout premier passage, sans date connue : gardé pour ne pas l'annoncer, jamais affiché.
  silent     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  pushed_at  TEXT,
  read_at    TEXT
);
CREATE INDEX signals_by_day ON signals (day);

-- Un appareil qui accepte les notifications.
CREATE TABLE push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
