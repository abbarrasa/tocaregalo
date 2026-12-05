-- Provider identifiers are application-defined and existing Google identities and OAuth states are retained.
CREATE TABLE social_accounts_provider_neutral (
  provider TEXT NOT NULL CHECK (length(trim(provider)) > 0),
  subject TEXT NOT NULL CHECK (length(trim(subject)) > 0),
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  linked_at_ms INTEGER NOT NULL,
  PRIMARY KEY (provider, subject),
  UNIQUE (provider, account_id)
) STRICT;
INSERT INTO social_accounts_provider_neutral (provider, subject, account_id, email, linked_at_ms)
SELECT provider, subject, account_id, email, linked_at_ms FROM social_accounts;
DROP TABLE social_accounts;
ALTER TABLE social_accounts_provider_neutral RENAME TO social_accounts;
CREATE INDEX social_accounts_by_email ON social_accounts(provider, email);

CREATE TABLE oauth_states_provider_neutral (
  state_hash TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL CHECK (length(trim(provider)) > 0),
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL
) STRICT;
INSERT INTO oauth_states_provider_neutral (state_hash, provider, created_at_ms, expires_at_ms)
SELECT state_hash, provider, created_at_ms, expires_at_ms FROM oauth_states;
DROP TABLE oauth_states;
ALTER TABLE oauth_states_provider_neutral RENAME TO oauth_states;
CREATE INDEX oauth_states_expiry ON oauth_states(expires_at_ms);
