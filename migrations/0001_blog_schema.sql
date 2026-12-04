-- Ro's Family Clinic blog schema (third normal form).
--
-- authors        one row per allow-listed Google account that has signed in.
--                The allow-list itself lives in the ALLOWED_EMAILS secret, not
--                here, so removing an email revokes access immediately.
-- posts          one row per article; every non-key column depends only on id.
--                Reading time and fallback excerpts are derived at read time,
--                never stored.
-- tags           blog categories; name and slug are both candidate keys.
-- post_tags      the many-to-many relation between posts and tags.
-- blog_settings  a single typed row of index-page copy and paging preferences.
--
-- D1 enforces foreign keys by default (equivalent to PRAGMA foreign_keys = on).

CREATE TABLE authors (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE posts (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 100),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  excerpt TEXT NOT NULL DEFAULT '' CHECK (length(excerpt) <= 300),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 100000),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  author_id INTEGER NOT NULL REFERENCES authors (id) ON DELETE RESTRICT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (status = 'draft' OR published_at IS NOT NULL)
);

CREATE INDEX posts_status_published_at ON posts (status, published_at DESC);
CREATE INDEX posts_author_id ON posts (author_id);

CREATE TABLE tags (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(name) BETWEEN 1 AND 40),
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 50),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 160),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE post_tags (
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
) WITHOUT ROWID;

CREATE INDEX post_tags_tag_id ON post_tags (tag_id);

CREATE TABLE blog_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  eyebrow TEXT NOT NULL CHECK (length(eyebrow) BETWEEN 1 AND 60),
  heading TEXT NOT NULL CHECK (length(heading) BETWEEN 1 AND 120),
  lede TEXT NOT NULL CHECK (length(lede) BETWEEN 1 AND 400),
  posts_per_page INTEGER NOT NULL DEFAULT 9 CHECK (posts_per_page BETWEEN 3 AND 48),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO blog_settings (id, eyebrow, heading, lede, posts_per_page)
VALUES (
  1,
  'Clinic blog',
  'Notes on everyday health.',
  'Practical guidance, clinic updates, and seasonal reminders from the Ro''s Family Clinic care team.',
  9
);
