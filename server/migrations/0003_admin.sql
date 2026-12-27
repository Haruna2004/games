-- The stats page: devices that are signed in (hashed), and passcode tries per day.
CREATE TABLE admin_sessions (token TEXT PRIMARY KEY, until TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE admin_tries (day TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;
