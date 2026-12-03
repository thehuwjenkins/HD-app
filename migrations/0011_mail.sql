-- Client link views (quote / invoice opened) and the email HQ sends and receives through Gmail.
-- Kept outside the workspace records: they grow, and writing them never conflicts with staff edits.
CREATE TABLE IF NOT EXISTS link_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL, kind TEXT NOT NULL, first_at TEXT NOT NULL, last_at TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1, device TEXT, place TEXT
);
CREATE INDEX IF NOT EXISTS link_views_job ON link_views(job_id, last_at);
CREATE TABLE IF NOT EXISTS mail_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT, kind TEXT, direction TEXT NOT NULL, at TEXT NOT NULL, by_email TEXT,
  from_addr TEXT, to_addr TEXT, subject TEXT, snippet TEXT,
  gmail_id TEXT UNIQUE, thread_id TEXT, message_id TEXT
);
CREATE INDEX IF NOT EXISTS mail_log_thread ON mail_log(thread_id);
CREATE INDEX IF NOT EXISTS mail_log_job ON mail_log(job_id, at);
