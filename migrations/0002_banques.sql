-- Connexions bancaires en lecture seule. Rien ici ne quitte le serveur : ces identifiants
-- ne servent à rien sans la clé privée, qui vit dans les secrets du Worker.
CREATE TABLE bank_connections (
  id           TEXT PRIMARY KEY,
  bank         TEXT NOT NULL,
  valid_until  TEXT NOT NULL,
  -- [{ uid, accountId }] : le compte chez Enable Banking et le compte MTM correspondant.
  accounts     TEXT NOT NULL CHECK (json_valid(accounts)),
  skipped      TEXT NOT NULL CHECK (json_valid(skipped)),
  psu_headers  TEXT NOT NULL CHECK (json_valid(psu_headers)),
  attempted_at TEXT,
  fetched_at   TEXT,
  error        TEXT
);

-- Demandes d'accord en cours : le retour de la banque doit présenter un numéro connu et récent.
CREATE TABLE bank_requests (
  state       TEXT PRIMARY KEY,
  bank        TEXT NOT NULL,
  psu_headers TEXT NOT NULL CHECK (json_valid(psu_headers)),
  created_at  TEXT NOT NULL
);
