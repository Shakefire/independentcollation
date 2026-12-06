-- Phase 5: user admin listing indexes + login-id serial counters.

CREATE INDEX IF NOT EXISTS users_account_status ON users (account_status);
CREATE INDEX IF NOT EXISTS users_created_at ON users (created_at);

CREATE TABLE login_id_counters (
  prefix TEXT PRIMARY KEY NOT NULL,
  next_serial INTEGER NOT NULL
);
