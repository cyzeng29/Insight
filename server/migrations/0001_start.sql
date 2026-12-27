-- One row per copy of the app. Only a hash of its token is kept.
CREATE TABLE installs (
  token_hash TEXT PRIMARY KEY,
  created_day TEXT NOT NULL
) WITHOUT ROWID;

-- Daily counters. "who" is a token hash, a keyed hash of a network address, or "all".
CREATE TABLE usage (
  day TEXT NOT NULL,
  who TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, who, kind)
) WITHOUT ROWID;
