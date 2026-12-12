CREATE TABLE legal_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  active_until INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1))
);

CREATE TABLE legal_credit_grants (
  reference TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES legal_accounts(id),
  entries INTEGER NOT NULL CHECK (entries > 0),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX legal_credit_grants_account ON legal_credit_grants(account_id);

CREATE TABLE legal_usage (
  account_id TEXT NOT NULL REFERENCES legal_accounts(id),
  request_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  entries INTEGER NOT NULL CHECK (entries > 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (account_id, request_id)
);

CREATE VIEW legal_balances AS
SELECT id AS account_id, active_until, revoked,
  (SELECT coalesce(sum(entries), 0) FROM legal_credit_grants WHERE account_id = a.id) -
  (SELECT coalesce(sum(entries), 0) FROM legal_usage WHERE account_id = a.id) AS balance
FROM legal_accounts AS a;
