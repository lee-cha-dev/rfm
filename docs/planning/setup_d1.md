# D1 + automated deploy setup

One-time setup for the blog's Cloudflare D1 database and the CI/CD pipeline.
When every step here is done, the only thing you ever do again is **merge into
`master`**. GitHub Actions then:

1. lints, tests, and builds the site;
2. applies any new files in `migrations/` to the production D1 database;
3. deploys the site and the `/api` code to the `rfm` Cloudflare Worker.

If step 1 or 2 fails, nothing is deployed. You never run
`npm run db:migrate:remote` by hand, including for the very first migration.

Do the steps in order. Steps 1–4 happen in the Cloudflare and GitHub websites.
Steps 5 and 6 are already done in the repository. Step 7 is the merge. Step 8,
the app secrets, can only be done after that first merge.

| Value used below | Meaning |
| --- | --- |
| `rfm` | The Cloudflare Worker's name (`name` in `wrangler.toml`) |
| `rfm-blog` | The D1 database name (`database_name` in `wrangler.toml`) |
| `master` | The production branch |

---

Steps 1–4 and 8 are all done in the browser, at `https://dash.cloudflare.com` and on
GitHub. No command line is needed. Cloudflare renames menu items now and then;
if a label differs slightly, the nearest match is the one meant.

## Step 1: Copy your Account ID

1. Sign in at `https://dash.cloudflare.com`.
2. In the left sidebar open **Workers & Pages**.
3. On the right of that page, under **Account details**, copy the
   **Account ID** (32 letters and digits).

Keep it; you need it in step 4.

## Step 2: Create the D1 database

1. Left sidebar → **Storage & Databases → D1 SQL Database**.
2. **Create Database**.
3. Name: `rfm-blog` (exactly). Leave the location on automatic.
4. **Create**.
5. On the database's page, copy the **Database ID** (a UUID). It is already in
   `wrangler.toml` (step 5).

Do **not** create any tables or run anything in the console. The first merge
creates the whole schema from `migrations/`.

## Step 3: Stop Cloudflare deploying on its own

`rfm` is a Cloudflare **Worker** connected to the GitHub repository. Today
Cloudflare builds and deploys it on every push with `npx wrangler deploy`.
That has to stop, or every merge is deployed twice and one of those deploys
skips the database migrations.

1. **Workers & Pages → rfm → Settings → Builds**.
2. Turn **Disable builds** on.

Leave everything else on that page as it is (repository, production branch,
build and deploy commands, API token). GitHub Actions is now the only thing
that deploys.

Then, on the same Settings page, check **Domains & Routes**:
`rosfamilyclinic.com` must be listed. Admin sign-in only works on that
address, the one origin registered with Google; signing in from the
`*.workers.dev` address is refused by Google, which is expected.

## Step 4: Give GitHub Actions access to Cloudflare

### 4a. Create an API token

Cloudflare dashboard → profile icon → **My Profile → API Tokens → Create
Token → Custom token**:

- **Permissions**
  - Account → **Workers Scripts** → **Edit**
  - Account → **D1** → **Edit**
  - Account → **Account Settings** → **Read**
  - User → **User Details** → **Read**
- **Account Resources**: Include → your account
- No expiry (or set a reminder; when it expires, deploys fail until replaced)

Create it and copy the token. It is shown once.

### 4b. Store it in the GitHub repository

In the browser: repository → **Settings → Secrets and variables → Actions →
New repository secret**. Add exactly these two names:

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | The token from 4a |
| `CLOUDFLARE_ACCOUNT_ID` | The Account ID from step 1 |

## Step 5: The database id in `wrangler.toml` (already done)

`wrangler.toml` now carries the real id of the `rfm-blog` database:

```toml
[[d1_databases]]
binding = "DB"
database_name = "rfm-blog"
database_id = "03d3825f-0be6-4c9d-9620-899513e4922b"
migrations_dir = "migrations"
```

The id is not a secret and is committed: both the deploy and the migration
step read it from this file. The only thing to confirm is that `name = "rfm"`
at the top matches the Worker's name in the dashboard, which it does.

## Step 6: The workflow (already applied on this branch)

`.github/workflows/deploy-pages.yml` already contains exactly this. There is
nothing to edit; it is shown so you can see what runs:

```yaml
name: CI and deploy

on:
  push:
    branches: [master]
  workflow_dispatch:

permissions:
  contents: read

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - name: Check out repository
        uses: actions/checkout@v7

      - name: Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Lint, test, and build
        run: npm run verify

      - name: Keep the build for the deploy job
        uses: actions/upload-artifact@v7
        with:
          name: dist
          path: dist
          if-no-files-found: error
          retention-days: 1

  deploy:
    needs: verify
    if: github.ref == 'refs/heads/master'
    runs-on: ubuntu-latest
    # One production release at a time, in order; never cancel one midway.
    concurrency:
      group: production-deploy
      cancel-in-progress: false
    env:
      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
    steps:
      - name: Check out repository
        uses: actions/checkout@v7

      - name: Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Fetch the verified build
        uses: actions/download-artifact@v8
        with:
          name: dist
          path: dist

      - name: Apply database migrations
        run: npx wrangler d1 migrations apply rfm-blog --remote

      - name: Deploy site and API to the Cloudflare Worker
        run: npx wrangler deploy
```

What this does:

- **Pushes to `master`** (every merge) run `verify`, then `deploy`.
- **Nothing else triggers it.** Pull requests and pushes to other branches
  run nothing.
- **Migrations run before the deploy.** Wrangler records what it has applied
  in a `d1_migrations` table inside the database, so each file runs exactly
  once and a merge with no new migration is a no-op. In CI it does not prompt.
- **A failed migration stops the deploy**, so new code never goes live against
  a schema it does not have. Wrangler rolls the failed file back.
- The deploy compiles `functions/` into the Worker script, uploads it with
  `dist`, and reads the D1 binding from `wrangler.toml`.
- **Run workflow** on the Actions tab redeploys `master` manually if needed.

The workflow never needs editing for a new migration. It applies whatever
is in `migrations/` that production has not yet run.

## Step 7: Merge

Merge the branch into `master`, then watch the run on the repository's
**Actions** tab.

Expected on this first run: `verify` passes, **Apply database migrations**
lists `0001` through `0005` as applied, and the deploy step prints the
deployment URL.

Then check production:

1. `https://rosfamilyclinic.com/api/blog` returns JSON, not a 503
   `database_not_configured`.
2. `/blog` loads with no posts and no error.

The site and the public blog are live at this point. Admin sign-in answers
"Administrator sign-in is not configured on this server." until step 8.

## Step 8: Set the four production secrets on the Worker

This has to come **after** the first merge. Until then the Worker is only
static files, and the dashboard refuses with "Variables cannot be added to a
Worker that only has static assets." Step 7 deploys the API code, which
unlocks it.

The Functions read exactly these four names (`functions/_lib/auth.js`). Your
local `.env` is git-ignored and never reaches Cloudflare, so each one has to
be set on the Worker once.

1. **Workers & Pages → rfm → Settings**.
2. **Variables and Secrets → Add**. This is the section near the top of
   Settings, not the one inside **Builds** (that one is only for build time).
3. Type: **Secret**. (Not *Text*: a secret is encrypted and hidden after
   saving.)
4. Variable name: one of the four names below, exactly, in capitals.
5. Value: the bare value from `.env`. No quotes, no `NAME=` prefix, no
   trailing space.
6. **Deploy** (or **Save**). Repeat until all four are listed. Each save
   redeploys the current site with the new secret, which is harmless.

| Secret | Value | What the code requires |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Copy from `.env`. OAuth client ID, ends in `.apps.googleusercontent.com` | Not empty; the client that already lists `https://rosfamilyclinic.com/api/auth/google/callback` as a redirect URI |
| `GOOGLE_OAUTH_KEY` | Copy from `.env`. OAuth client secret, starts with `GOCSPX-` | Not empty; must belong to the same client |
| `ALLOWED_EMAILS` | Copy from `.env`, or the production list of admins | Comma-separated, at least one address; case and spaces around commas are ignored |
| `SESSION_SECRET` | Copy from `.env` | At least 32 characters |

All four are a straight copy from `.env`: one set of values, local and
production.

When you are done, the Variables and Secrets list shows all four names with
hidden values. Do **not** add anything for the database here: the `DB` binding
comes from `wrangler.toml` (step 5).

Each secret takes effect the moment it is saved; no redeploy or merge is
needed. They survive every later deploy. You only come back here to change who
is in `ALLOWED_EMAILS`.

Then confirm sign-in:

1. `https://rosfamilyclinic.com/admin` → *Continue with Google* with an
   address in `ALLOWED_EMAILS` signs you in; a different account is refused.
2. Create, publish, and delete a test post.

Setup is finished. Nothing above is repeated.

---

## From now on

### Shipping anything

Merge into `master`. That is all.

### Changing the database

1. Add the next numbered file: `migrations/0006_<what_it_does>.sql`.
2. `npm run db:migrate:local` and test against it locally.
3. Merge. CI applies it to production before deploying the code that needs it.

Three rules keep this hands-off:

- **Never edit or rename a migration that has been merged.** It has already
  run in production and will not run again. Fix mistakes with a new file.
- **Keep each migration compatible with the code that is live before it.**
  The schema changes a few seconds before the new code arrives, and stays
  changed if the deploy step then fails. Adding tables, nullable columns, and
  columns with defaults is always safe. To drop or rename a column, ship the
  code that stops using it first, and remove it in a later merge.
- **Numbers decide the order.** If two branches both add `0006_…`, renumber
  one before merging.

### If a run fails

| Failed step | State of production | What to do |
| --- | --- | --- |
| Lint, test, and build | Unchanged | Fix and merge again |
| Apply database migrations | Unchanged (the failed file is rolled back; earlier files in the same run stay applied) | Fix the SQL in a new commit and merge |
| Deploy | New schema, previous code still live | Re-run the job from the Actions tab |
| Any step, with an authentication error | Unchanged | The API token expired or was revoked: repeat step 4 |

### Undoing a bad migration or bad data

D1 keeps 30 days of point-in-time history (Time Travel). This emergency
restore is the one task here with no dashboard button: it needs a terminal in
this repository, after a one-time `npx wrangler login`.

```bash
npx wrangler d1 time-travel info rfm-blog
npx wrangler d1 time-travel restore rfm-blog --timestamp=<ISO time before the problem>
```

Restoring rewinds everything, including posts written after that time, and
also rewinds the `d1_migrations` table, so the next merge re-applies the
migrations that were undone. Revert or fix the offending migration file
before merging again.

### Undoing a bad deploy

Dashboard → **Workers & Pages → rfm → Deployments** → the previous deployment
→ **Rollback**. This only swaps the code; it does not touch the database.

### Things that still live outside the repository

| What | Where | When you touch it |
| --- | --- | --- |
| The four app secrets | The `rfm` Worker's settings (step 8) | Adding or removing an admin, rotating a secret |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub repository secrets (step 4) | Only if the token expires or is revoked |
| OAuth redirect URIs | Google Cloud Console (already set for `https://rosfamilyclinic.com`) | Only when the site's domain changes |

A secret changed in the dashboard takes effect as soon as you save it there.
