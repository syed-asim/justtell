CREATE TABLE users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text,
  language    text NOT NULL DEFAULT 'en',
  rev         bigint NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- The ways someone can sign in. One account can have several.
CREATE TABLE identities (
  type        text NOT NULL CHECK (type IN ('email', 'phone', 'google')),
  value       text NOT NULL,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (type, value)
);
CREATE INDEX identities_user ON identities (user_id);

-- Only a hash of each token is kept, so a leaked database can't be used to sign in.
CREATE TABLE sessions (
  token_hash  bytea PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_used   timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE login_codes (
  id           uuid PRIMARY KEY,
  type         text NOT NULL,
  destination  text NOT NULL,
  code_hash    bytea NOT NULL,
  attempts     int NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL
);
CREATE INDEX login_codes_destination ON login_codes (type, destination);

-- Keys are hashes, so this table holds no addresses.
CREATE TABLE rate_limits (
  key         bytea NOT NULL,
  period      bigint NOT NULL,
  count       int NOT NULL,
  expires_at  timestamptz NOT NULL,
  PRIMARY KEY (key, period)
);

-- Tasks, board stages, settings and chat messages. rev is the person's change counter
-- when the record was last written; a phone asks for everything after the rev it has.
CREATE TABLE records (
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind     text NOT NULL,
  id       text NOT NULL,
  data     jsonb NOT NULL,
  times    jsonb NOT NULL,
  rev      bigint NOT NULL,
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX records_changes ON records (user_id, rev);
