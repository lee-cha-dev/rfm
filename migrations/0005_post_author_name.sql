-- Per-post author name.
--
-- author_name  The byline readers see. Set from the editor's Author field,
--              which starts with the signed-in author's profile name and can be
--              changed per post. NULL falls back to authors.display_name.

ALTER TABLE posts ADD COLUMN author_name TEXT
  CHECK (author_name IS NULL OR length(author_name) BETWEEN 1 AND 80);
