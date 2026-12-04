-- Scheduled publishing.
--
-- scheduled_at  UTC time a draft should go live (entered in Central Time in the
--               admin). Only drafts carry one. The API publishes due posts at
--               the start of every request (Pages Functions have no cron), using
--               the scheduled time as the publish date.

ALTER TABLE posts ADD COLUMN scheduled_at TEXT;

CREATE INDEX posts_scheduled_at ON posts (scheduled_at);
