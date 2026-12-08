#!/usr/bin/env sh
set -e

# 1. Migrate: apply any new files in migrations/ to the local D1 database
npx wrangler d1 migrations apply rfm-blog --local -c wrangler.toml

# 2. Build: the site into dist/ (the Worker serves it, and /blog/* link previews need it)
npm run build

# 3. Run: the Worker (API + built site) on http://localhost:8788
npx wrangler dev -c wrangler.toml --port 8788