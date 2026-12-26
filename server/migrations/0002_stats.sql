-- How often things happened each day (UTC). Counts only: nothing here is about one person.
CREATE TABLE stats (
  day TEXT NOT NULL,
  name TEXT NOT NULL, -- see countersFor() in server/events.ts
  game TEXT NOT NULL, -- '' = the front page
  detail TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, name, game, detail)
) WITHOUT ROWID;
-- Which three-day reports have gone out.
CREATE TABLE reports (period INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')));
