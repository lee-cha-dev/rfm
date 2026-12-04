-- Hide and Recently deleted.
--
-- hidden_at   set when a published post is hidden from the public blog; it
--             keeps its web address and first-publish date and can be shown again.
-- deleted_at  set when a post is moved to Recently deleted; it is excluded
--             everywhere except that panel and permanently removed 30 days later
--             (the admin API purges expired rows whenever the lists load).

ALTER TABLE posts ADD COLUMN hidden_at TEXT;
ALTER TABLE posts ADD COLUMN deleted_at TEXT;

CREATE INDEX posts_deleted_at ON posts (deleted_at);
