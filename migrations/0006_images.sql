-- Pictures: a blog image for each post, and pictures inside post bodies.
--
-- images       one row per stored picture file. The browser converts every
--              upload to WebP before sending it (JPEG or PNG only where the
--              browser cannot write WebP), so content_type is one of three.
--              data holds the file as base64 text: D1 hands text back to the
--              Worker far more cheaply than a BLOB, and one row may not exceed
--              2 MB, which caps a stored picture at 1,400,000 bytes.
--              preview_of marks a row as the small JPEG copy of another
--              picture, used for link previews (social media, text messages)
--              because some preview services cannot read WebP. It is deleted
--              with its original.
-- post_images  which pictures each post's body uses (many-to-many). Kept in
--              step on every save so pictures no post uses can be cleaned up:
--              the admin API deletes pictures that are 30 days old and neither
--              in this table, nor a blog image, nor a preview of either.
-- posts.cover_image_id   the post's blog image, shown under the title and
--                        byline and in link previews. NULL when there is none.
-- posts.cover_image_alt  its description for screen readers and previews.

CREATE TABLE images (
  id TEXT PRIMARY KEY CHECK (length(id) = 32 AND id NOT GLOB '*[^0-9a-f]*'),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/webp', 'image/jpeg', 'image/png')),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 8192),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 8192),
  data TEXT NOT NULL CHECK (length(data) BETWEEN 4 AND 1866668),
  preview_of TEXT REFERENCES images (id) ON DELETE CASCADE,
  uploaded_by INTEGER REFERENCES authors (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One preview per picture.
CREATE UNIQUE INDEX images_preview_of ON images (preview_of) WHERE preview_of IS NOT NULL;
CREATE INDEX images_created_at ON images (created_at);

CREATE TABLE post_images (
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  image_id TEXT NOT NULL REFERENCES images (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, image_id)
) WITHOUT ROWID;

CREATE INDEX post_images_image_id ON post_images (image_id);

ALTER TABLE posts ADD COLUMN cover_image_id TEXT REFERENCES images (id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN cover_image_alt TEXT NOT NULL DEFAULT '' CHECK (length(cover_image_alt) <= 300);

CREATE INDEX posts_cover_image_id ON posts (cover_image_id);
