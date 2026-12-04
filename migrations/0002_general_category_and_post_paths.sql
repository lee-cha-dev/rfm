-- Word-style editor release.
--
-- 1. Seed the protected "General" category used when a post has no category.
-- 2. File every uncategorized post under General.
-- 3. Move post slugs to the "category/title" form used in /blog/<category>/<title>.
--    The category part is the post's first category alphabetically. Slugs stay
--    fixed after publication, so this only rewrites single-segment slugs.
-- Post bodies saved before this release are plain text; the API converts them
-- to paragraphs on read, and the next save stores the editor document.

INSERT INTO tags (name, slug, description)
VALUES ('General', 'general', 'Posts that are not filed under a specific topic.')
ON CONFLICT DO NOTHING;

INSERT INTO post_tags (post_id, tag_id)
SELECT p.id, (SELECT id FROM tags WHERE slug = 'general')
  FROM posts p
 WHERE NOT EXISTS (SELECT 1 FROM post_tags pt WHERE pt.post_id = p.id);

UPDATE posts
   SET slug = substr(
         (SELECT t.slug
            FROM post_tags pt
            JOIN tags t ON t.id = pt.tag_id
           WHERE pt.post_id = posts.id
           ORDER BY t.name COLLATE NOCASE
           LIMIT 1) || '/' || slug,
         1, 100)
 WHERE instr(slug, '/') = 0;
