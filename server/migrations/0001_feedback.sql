-- Notes from players. Nothing here says who wrote them.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  kind TEXT NOT NULL,
  page TEXT, -- the game it was sent from; NULL = front page
  text TEXT NOT NULL
);
CREATE INDEX feedback_at ON feedback (at);
