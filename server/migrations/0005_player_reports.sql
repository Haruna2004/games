-- Players reported by other players, with what they had just sent.
CREATE TABLE player_reports (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  game TEXT NOT NULL,
  name TEXT NOT NULL,
  why TEXT NOT NULL,
  said TEXT NOT NULL
);
CREATE INDEX player_reports_at ON player_reports (at);
