-- One row per farm. `state` is the same JSON the bundled sample uses
-- (backlog + fields), `version` increases by one on every accepted write.
CREATE TABLE IF NOT EXISTS farm (
  id         TEXT PRIMARY KEY,
  state      TEXT NOT NULL,
  version    INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

-- Every accepted write, so seasonal review and agent reports can replay
-- how the hillside changed (fields, sheep, penned counts) without a rewrite.
CREATE TABLE IF NOT EXISTS farm_history (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  farm_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  state   TEXT NOT NULL,
  source  TEXT NOT NULL DEFAULT 'app',
  at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS farm_history_farm ON farm_history (farm_id, version);
