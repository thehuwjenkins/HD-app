-- Show designs: lighting rigs (looks and chases, exported to QLC+) and mixing desk channel lists.
CREATE TABLE IF NOT EXISTS shows (
  id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL CHECK (json_valid(data)),
  updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
);
