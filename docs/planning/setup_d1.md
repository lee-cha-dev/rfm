# D1 + automated deploy setup

One-time setup for the blog's Cloudflare D1 database and the CI/CD pipeline.
When every step here is done, the only thing you ever do again is **merge into
`master`**. GitHub Actions then:

1. lints, tests, and builds the site;
2. applies any new files in `migrations/` to the production D1 database;
3. deploys the site and the `/api` Pages Functions to Cloudflare Pages.

If step 1 or 2 fails, nothing is deployed. You never run
`npm run db:migrate:remote` by hand, including for the very first migration.

Do the steps in order. Steps 1–5 happen in a terminal and two dashboards.
Step 6 is the only file you edit. Step 7 is already done. Step 8 is the merge.

| Value used below | Meaning |
| --- | --- |
| `rfm` | The Cloudflare Pages project name (`name` in `wrangler.toml`) |
| `rfm-blog` | The D1 database name (`database_name` in `wrangler.toml`) |
| `master` | The production branch |

---

## Step 1: Log in to Cloudflare

```bash
npx wrangler login
npx wrangler whoami
```

`login` opens a browser. `whoami` prints a table with your **Account ID**.
Copy it; you need it in step 5.

## Step 2: Create the D1 database

```bash
npx wrangler d1 create rfm-blog
```

- If Wrangler offers to add the binding to your config for you, answer **No**.
- Copy the `database_id` it prints (a UUID).

If you ever lose it: `npx wrangler d1 list`.

Do **not** run any migration now. CI applies all five existing migrations on
the first merge.

## Step 3: Make sure the Pages project exists

```bash
npx wrangler pages project list
```

**If `rfm` is not in the list**, create it:

```bash
npx wrangler pages project create rfm --production-branch master
```

**If a project already exists under a different name**, either use that name
everywhere this document says `rfm` (including `name` in `wrangler.toml` and
`--project-name` in the workflow), or create `rfm` as above.

**If the existing project is connected to GitHub** (Cloudflare builds it
itself on every push), turn that off so the site is not deployed twice and
never deployed without its migrations: dashboard → **Workers & Pages → the
project → Settings → Build → Branch control**, and disable automatic
deployments for both production and preview branches. GitHub Actions becomes
the only thing that deploys.

Admin sign-in only works on `https://rosfamilyclinic.com`, the one origin
registered with Google. Confirm that domain is attached to this project:
dashboard → **Workers & Pages → rfm → Custom domains**. Signing in from the
`*.pages.dev` address is refused by Google, which is expected.

## Step 4: Set the four production secrets on the Pages project

The Functions read exactly these four names (`functions/_lib/auth.js`). Your
local `.env` is git-ignored and never reaches Cloudflare, so each one has to
be set on the Pages project once. The names are case-sensitive.

Run each command and paste the value when prompted. Paste the bare value: no
quotes, no `NAME=` prefix.

```bash
npx wrangler pages secret put GOOGLE_CLIENT_ID --project-name rfm
npx wrangler pages secret put GOOGLE_OAUTH_KEY --project-name rfm
npx wrangler pages secret put ALLOWED_EMAILS   --project-name rfm
npx wrangler pages secret put SESSION_SECRET   --project-name rfm
```

| Secret | Value | What the code requires |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Copy from `.env`. OAuth client ID, ends in `.apps.googleusercontent.com` | Not empty; the client that already lists `https://rosfamilyclinic.com/api/auth/google/callback` as a redirect URI |
| `GOOGLE_OAUTH_KEY` | Copy from `.env`. OAuth client secret, starts with `GOCSPX-` | Not empty; must belong to the same client |
| `ALLOWED_EMAILS` | Copy from `.env`, or the production list of admins | Comma-separated, at least one address; case and spaces around commas are ignored |
| `SESSION_SECRET` | Copy from `.env` | At least 32 characters |

All four are a straight copy from `.env`: one set of values, local and
production.

These commands set the **production** environment, which is the only one this
pipeline deploys to. The dashboard does the same thing if you prefer it:
**Workers & Pages → rfm → Settings → Variables and Secrets → Add**, type
**Secret**, environment **Production**.

Check all four are listed (values are never shown again):

```bash
npx wrangler pages secret list --project-name rfm
```

If any of the four is missing or too short, the site still loads but sign-in
fails closed with "Administrator sign-in is not configured on this server."
`DB` is not a secret: it comes from `wrangler.toml` (step 6).

These live in Cloudflare and survive every deploy. You only come back here to
change who is in `ALLOWED_EMAILS`.

## Step 5: Give GitHub Actions access to Cloudflare

### 5a. Create an API token

Cloudflare dashboard → profile icon → **My Profile → API Tokens → Create
Token → Custom token**:

- **Permissions**
  - Account → **Cloudflare Pages** → **Edit**
  - Account → **D1** → **Edit**
- **Account Resources**: Include → your account
- No expiry (or set a reminder; when it expires, deploys fail until replaced)

Create it and copy the token. It is shown once.

### 5b. Store it in the GitHub repository

In the browser: repository → **Settings → Secrets and variables → Actions →
New repository secret**. Add exactly these two names:

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | The token from 5a |
| `CLOUDFLARE_ACCOUNT_ID` | The Account ID from step 1 |

## Step 6: Put the real database id in `wrangler.toml`

Replace the placeholder and delete the two comment lines above it:

```toml
[[d1_databases]]
binding = "DB"
database_name = "rfm-blog"
database_id = "<the UUID from step 2>"
migrations_dir = "migrations"
```

The id is not a secret and must be committed: both the deploy and the
migration step read it from this file. Also confirm `name = "rfm"` at the top
matches the project from step 3.

## Step 7: The workflow (already applied on this branch)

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

      - name: Deploy site and API to Cloudflare Pages
        run: npx wrangler pages deploy dist --project-name rfm --branch master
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
- The deploy uploads `dist` plus the `functions/` directory, and reads the D1
  binding from `wrangler.toml`.
- **Run workflow** on the Actions tab redeploys `master` manually if needed.

The workflow never needs editing for a new migration. It applies whatever
is in `migrations/` that production has not yet run.

## Step 8: Merge and confirm

Merge the branch into `master`, then watch the run on the repository's
**Actions** tab.

Expected on this first run: `verify` passes, **Apply database migrations**
lists `0001` through `0005` as applied, and the deploy step prints the
deployment URL.

Then check production:

1. `https://rosfamilyclinic.com/api/blog` returns JSON, not a 503
   `database_not_configured`.
2. `/blog` loads with no posts and no error.
3. `/admin` → *Continue with Google* with an address in `ALLOWED_EMAILS` signs
   you in; a different account is refused.
4. Create, publish, and delete a test post.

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
| Any step, with an authentication error | Unchanged | The API token expired or was revoked: repeat step 5 |

### Undoing a bad migration or bad data

D1 keeps 30 days of point-in-time history (Time Travel):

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
| The four app secrets | Cloudflare Pages project (step 4) | Adding or removing an admin, rotating a secret |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub repository secrets (step 5) | Only if the token expires or is revoked |
| OAuth redirect URIs | Google Cloud Console (already set for `https://rosfamilyclinic.com`) | Only when the site's domain changes |

A changed Pages secret takes effect on the next deploy: re-run the workflow
from the Actions tab after changing one.
