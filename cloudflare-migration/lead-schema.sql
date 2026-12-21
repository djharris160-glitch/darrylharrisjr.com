-- Proposed production schema. Do NOT apply to either existing test database.
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  form TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','review')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL,
  lease_until INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER,
  provider_message_id TEXT
);
CREATE INDEX IF NOT EXISTS leads_delivery ON leads(state, available_at, lease_until);
