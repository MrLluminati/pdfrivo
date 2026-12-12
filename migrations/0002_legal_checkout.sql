CREATE TABLE legal_checkouts (
  request_id TEXT PRIMARY KEY NOT NULL,
  claim_hash TEXT NOT NULL,
  entries INTEGER NOT NULL CHECK (entries > 0),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  provider_link_id TEXT UNIQUE,
  paid_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
