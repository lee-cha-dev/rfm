-- Privacy-first blog statistics.
--
-- post_daily_stats  Daily aggregate counts per post and normalized referrer
--                   (Google, Facebook, Instagram, Direct, or bare external
--                   domain). Stores only counts — no cookies, no IP addresses,
--                   no user agents, and no personal data.
-- post_view_dedup   Ephemeral per-day, per-post one-way hashes used solely to
--                   count unique views for the current UTC day. Rows from
--                   previous days are purged automatically.

CREATE TABLE post_daily_stats (
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  view_date TEXT NOT NULL CHECK (length(view_date) = 10),
  referrer TEXT NOT NULL CHECK (length(referrer) BETWEEN 1 AND 80),
  total_views INTEGER NOT NULL DEFAULT 0 CHECK (total_views >= 0),
  unique_views INTEGER NOT NULL DEFAULT 0 CHECK (unique_views >= 0),
  PRIMARY KEY (post_id, view_date, referrer)
) WITHOUT ROWID;

CREATE INDEX post_daily_stats_date ON post_daily_stats (view_date);
CREATE INDEX post_daily_stats_referrer ON post_daily_stats (referrer);

CREATE TABLE post_view_dedup (
  view_date TEXT NOT NULL CHECK (length(view_date) = 10),
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  visitor_hash TEXT NOT NULL CHECK (length(visitor_hash) = 64),
  PRIMARY KEY (view_date, post_id, visitor_hash)
) WITHOUT ROWID;
