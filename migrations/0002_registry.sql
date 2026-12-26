-- The Land Registry: which fields exist, what they are called, and which
-- pasture each stands on. One row per farm, written with the same
-- compare-and-swap on `version` as the farm state, but stored apart from it.
CREATE TABLE IF NOT EXISTS registry (
  id         TEXT PRIMARY KEY,
  data       TEXT NOT NULL,
  version    INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
