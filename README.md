# Ro's Family Clinic

A Vite 6 and React 19 conversion of the Ro's Family Clinic proof of concept.
The routed home experience includes the responsive site header and
mobile navigation, first-viewport hero, live clinic-hours status, contact
shortcuts, platform-aware directions, practice story, grouped services, and
accepted-insurance matrix on top of the shared foundation. Dedicated About,
Blog, FAQ, and Privacy routes reuse that same clinic content. The Blog is backed
by Cloudflare Pages Functions and a Cloudflare D1 (SQLite) database, with an
administrators-only editor at `/admin` (see [Blog and admin](#blog-and-admin)). Services and Hours &
Location stay on Home, where patients can reach them without opening redundant
pages. The home page keeps a short FAQ preview and a responsive clinic-contact
panel with direct phone and secure Patient Portal links. React Router 8 supplies
the shared site shell, route-aware navigation, wildcard 404, route focus/scroll
behavior, and safe root recovery.

## Requirements

- Node.js ^20.19.0, ^22.13.0, or >=24.0.0 (validated with Node 24.1.0)
- npm 11 or newer

## Commands

```bash
npm ci
npm run dev
npm run lint
npm test
npm run test:routes
npm run build
npm run verify
npm run preview

# Blog API and database (Cloudflare Pages Functions + D1)
npm run dev:api            # Pages Functions + local D1 on http://127.0.0.1:8788
npm run db:migrate:local   # apply migrations/ to the local D1 database
npm run db:migrate:remote  # apply migrations/ to the production D1 database
npm run test:api           # API tests only
npm run preview:pages      # production build served by Pages locally
```

`npm run dev` starts the development server. `npm run build` creates the
production bundle in `dist`, and `npm run preview` serves that bundle locally.
Use `npm ci` for a lockfile-exact clean install. `npm run test:routes` is the
focused route, metadata, and accessibility smoke suite; `npm run verify` runs
the complete lint, test, and production-build gate.

## Temporary GitHub Pages deployment

The workflow in `.github/workflows/deploy-pages.yml` runs the lint, test, and
production-build gates on Ubuntu, then deploys `dist` to GitHub Pages. It runs
after every push to `master` and can also be started manually from the Actions
tab. Vite receives the Pages base path from GitHub, so the same workflow works
with the default project URL without hard-coding the repository owner or name.

Before the first deployment, open the GitHub repository's **Settings > Pages**
screen and select **GitHub Actions** under **Build and deployment > Source**.
Then push `master`, or run **CI and deploy to GitHub Pages** from the Actions
tab. The completed deployment job displays the temporary site URL; for this
repository it is expected to be `https://lee-cha-dev.github.io/rfm/`.

The workflow copies the built entry point to `404.html` because GitHub Pages
does not support SPA rewrite rules. This lets bookmarked and refreshed routes
such as `/rfm/about` boot React Router correctly. No custom domain, `CNAME`,
server, secret, or self-hosted Ubuntu instance is required.

## Source architecture

Dependencies flow inward from composition to native markup:

```text
main.jsx -> BrowserRouter/ErrorBoundary -> App routes -> SiteLayout -> interfaces -> feature components -> hooks/config -> base components -> HTML
```

- `src/interfaces` owns routed page composition. Interfaces coordinate state
  only when multiple children genuinely share it and do not render native HTML.
- `src/components` owns section and feature presentation. Every component has
  adjacent CSS and owns its local state.
- `src/components/base` is the only presentation layer that renders native HTML.
- `src/hooks` owns reusable stateful behavior; single-use hooks stay beside
  their component.
- `src/config` owns shared clinic content, paths, and route-ready configuration.
- `src/styles/tokens.css` owns design values; `global.css` contains only the
  reset, document defaults, focus treatment, and reduced-motion foundation.
- `src/tests` contains shared setup and cross-layer foundation tests. Focused
  component tests may live beside their component as the application grows.
- `src/utils/errorCodes.js` remains the authoritative error-message catalog.

Components and files use PascalCase (`HomePage.jsx`, `Page.jsx`), hooks use a
`use` prefix, and utilities/configuration use descriptive camelCase names.
Styles use component-prefixed BEM-like classes. Native markup, inline styles,
component libraries, and duplicated clinic literals are outside this
architecture. The only server code is the blog API in `functions/` (Cloudflare
Pages Functions), its SQL migrations in `migrations/`, and slug rules shared
with the browser in `shared/`.

The required documentation signature and a complete example live in
[`docs/jsdoc-template.md`](docs/jsdoc-template.md).

## Base component contracts

`src/components/base/index.js` is the public entry point for the native-markup
layer. It exports page and layout wrappers; header, main, footer, navigation,
and section landmarks; links and buttons; headings and text roles; images and
figures; lists and native disclosures; and labeled form controls. Feature and
interface components compose these exports instead of rendering HTML directly.

Variants are deliberately limited to treatments present in the POC. Links use
`plain`, `primary`, `ghost`, or `text`; external links opt in with `external`,
which applies a new browsing context plus `noopener noreferrer`. Headings keep
their semantic `level` independent of their `display` or `section` treatment.
`FormField` owns every label/control association and supports the POC's text,
telephone, email, select, and textarea fields.

## Routing and failure recovery

`src/config/routes.js` owns the paths and provisional metadata for `/`, `/about`,
`/blog`, `/blog/:slug`, `/faq`, `/privacy`, the `noindex` admin routes under
`/admin`, and the wildcard route.
`SiteLayout` keeps the header, focusable main outlet, and footer mounted across
client-side route changes. The shared interior-page header gives every dedicated
route one level-one heading. Header navigation contains page routes only and
marks the current page with `aria-current="page"`. Footer links retain useful
Home deep links for Services, Hours & Location, and Contact. Route changes
update the document title, description, robots directive, and social title and
description, then reset scroll and focus the main landmark. Supported routes
use `index, follow`; wildcard results use `noindex, nofollow`. The production
origin is not approved, so canonical and `og:url` tags are intentionally
deferred to the Sprint 12 metadata sign-off instead of publishing a guessed
URL.

The About route reuses the clinic story, photography, and quick-information
card. FAQ renders all questions once through the configured category map,
while the home route shows three of the six shared records. Privacy states only
the known browser-only form behavior, links directly to Tebra's platform privacy
policy, patient-portal terms, security notice, and Business Associate Agreement,
and points to HHS Notice of Privacy Practices guidance. The clinic-specific
notice remains unresolved; Sprint 12 still owns its approved privacy language.

`ErrorBoundary` wraps the routed application and normalizes render failures
through the project-owned `ERROR_CODES` catalog. The route-level 404 is separate
from that boundary. Recovery UI exposes retry, Home, and Contact without raw
exception details. See [`docs/error-handling.md`](docs/error-handling.md) for the
boundary limits and static-host fallback contract. Vite handles direct routes
in development and preview; `public/_redirects` provides the matching SPA
rewrite for compatible static hosts.

## Shared clinic content

`src/config/clinic.js` is the single source for brand copy, navigation, portal
destination, phone, address, seven-day hours, service groups, insurance
carriers, FAQs, contact reasons, and runtime assets. `CLINIC_CONFIG` is deeply
frozen. `validateClinicConfig` reports contract issues, while
`createClinicConfig` returns an immutable candidate or atomically falls back to
the known-safe POC defaults and can warn during development.

Sprint 11 replaced the home page's editorial notes with patient-facing draft
copy and expanded the FAQ to six shared records. The phone, address, hours,
insurance list, clinical claims, operational details, and clinic-specific
Tebra Patient Portal destination still await clinic-owner review. External
prototype links open in a new tab with referrer protection. Components must
consume these values from configuration even while unverified; they must not
duplicate or silently “correct” them locally.

Sprint 7 records every release-sensitive value in
`CLINIC_CONFIG.verification.fields`; all remain `unresolved`. The inventory date
is not an approval date. Sprint 11 owns editorial refinement; Sprint 12 owns
SME validation, placeholder replacement, privacy/legal language, URLs, metadata,
and release sign-off. See [`docs/sprint-7-baseline.md`](docs/sprint-7-baseline.md)
for the accessibility evidence, dependency inventory, and component-reuse map.

## First-viewport behavior

`SiteHeader`, `HeroSection`, and `QuickInformation` reproduce the POC through
the 760px layout and 980px navigation transitions. Mobile navigation owns its
disclosure and focus behavior in `useMobileNavigation`. Clinic status uses the
browser's local weekday and clock, updates once per minute, and treats opening
as inclusive and closing as exclusive. Directions use Apple Maps on supported
Apple mobile user agents and Google Maps otherwise.

## Core practice sections

`AboutSection`, `ServicesSection`, and `InsuranceSection` reproduce the POC's
paper, cream, and white sequence using only validated clinic configuration. The
about section layers the real clinic-front and waiting-room photos with intrinsic
dimensions and intentional cover crops. Service categories use semantic nested
lists and level-three group headings. The insurance matrix uses four columns at
760px and above, two columns from 621–759px, and one column at 620px and below.
None of these presentational sections owns state.

## Patient information and contact

`HoursSection` renders all seven entries from the same deeply frozen weekly
schedule consumed by the current-status hook and reuses the platform-aware
directions hook. `FaqSection` maps three of the six configured questions to
native `details` and `summary` disclosures; the dedicated FAQ route presents
all six. Both preserve browser keyboard and expanded-state behavior without
custom state.

`ClinicContactSection` presents the configured phone number and secure Patient
Portal link without collecting or submitting information through the public
website.

## Public assets

The seven runtime assets are exact copies of the POC files. The editable XCF
source remains in the POC and is intentionally not shipped.

| Asset | Location | Intrinsic size |
| --- | --- | ---: |
| Header logo | `public/assets/logos/Clinic-header.png` | 1637 x 807 |
| Primary logo | `public/assets/logos/ros-family-clinic-logo.png` | 1637 x 807 |
| Covered entrance | `public/assets/photos/clinic-covered-entrance.jpg` | 600 x 450 |
| Clinic front | `public/assets/photos/clinic-front.jpg` | 800 x 588 |
| Reception | `public/assets/photos/clinic-reception.jpg` | 1600 x 900 |
| Waiting room | `public/assets/photos/clinic-waiting-room.jpg` | 1800 x 1201 |
| Family care | `public/assets/photos/family-care.jpg` | 1800 x 1200 |

Runtime paths and dimensions are centralized in `src/config/assets.js`. Keep
that manifest and this table synchronized when an approved asset changes.

## Contributor workflows

### Add a routed page

1. Add the path and its provisional metadata to `src/config/routes.js`.
2. Create the page interface and its adjacent CSS file in `src/interfaces`.
   Compose existing feature and base components; interfaces do not render
   native markup directly.
3. Register the interface beneath `SiteLayout` in `src/App.jsx`.
4. Add navigation only where the page belongs. Keep labels and destinations in
   `CLINIC_CONFIG` when patients or clinic staff may revise them.
5. Extend `src/tests/Routing.test.jsx` and the cross-route accessibility cases,
   then run `npm run test:routes` and `npm run verify`.

Do not create dedicated Services or Hours routes unless the roadmap changes;
those destinations intentionally remain Home fragments.

### Maintain errors

Add or revise patient-safe messages only in `src/utils/errorCodes.js`, then
cover the mapping in `src/tests/errorNormalization.test.js`. Never place raw
exceptions, request data, or patient-entered content in the rendered fallback.
The boundary contract and static-host recovery behavior are documented in
[`docs/error-handling.md`](docs/error-handling.md).

### Update clinic content

Make shared public facts in `src/config/clinic.js`, not in individual pages or
sections. Update the matching `verification.fields` record with its source and
approval state only after clinic-owner confirmation, then validate every route
that consumes the value. The deliberate duplicated provider example is roster
configuration in `src/config/employees.js`; each record still requires a
unique internal `id`.

### Update assets

Place approved runtime media under `public/assets`, update the path and
intrinsic dimensions in `src/config/assets.js`, and update the asset table in
this README. Preserve meaningful alternative text at the content/configuration
boundary. Run the asset tests and inspect all affected responsive crops before
release.

## Release readiness

Sprint 10's reproducible technical and browser checks are recorded in
[`docs/release-checklist.md`](docs/release-checklist.md). Technical readiness
does not authorize hosting and does not substitute for the separate Sprint 12
clinic/legal approval of contact details, claims, privacy language, metadata,
and external destinations.

## Foundation constraints

- React is pinned to 19.2.8 and Vite to 6.4.3. Vite remains on major version 6
  to honor the supplied scaffold while using the latest stable 6.x release.
- Vitest, Testing Library, jest-dom, and jsdom are the only test additions.
- No component library or POC runtime dependency is included, with one
  deliberate exception: the blog editor uses TipTap 3 (ProseMirror), pinned to
  3.35.1 and code-split so only authors who open the editor download it
  (about 139 KB gzipped). Wrangler is the only other development addition; the
  blog API has no runtime dependencies beyond the Workers platform.

## Blog and admin

### What readers get

`/blog` opens with the newest post, the next four as **Recent posts**, and
**All posts** in pages of the configured size (*Show more posts*). The search
box and category checkboxes sit at the top of the page: no box checked shows
every post; one or more checked shows posts in **any** checked category; *Select
all* and *Clear* are provided. Search matches every word against titles,
summaries, category names, and author names. Filters are kept in the URL
(`/blog?q=flu&category=seasonal-health`) so results can be shared and the Back
button restores them. Posts live at `/blog/<category>/<title>` (for example
`/blog/seasonal-health/flu-shots-are-here`) and render the stored document
through React, never as HTML.

### What authors get

`/admin` is guarded on the server. Its left-hand navigation holds:

- **New Blog**: a Word-style editor. The title and body share one writing page
  that fills the center of the screen; publishing, categories, the optional
  card summary, and delete sit in a sticky panel at the far right (below the
  page on tablets and phones). No Markdown:
  the toolbar offers text styles (Normal, Heading, Subheading, Small heading),
  bold, italic, underline, strikethrough, bulleted and numbered lists, indent,
  alignment, quotes, divider lines, links, and clear formatting. Pasting from
  Word or Google Docs keeps headings, bold/italic/underline, alignment, links,
  and bulleted/numbered lists (Word's list paragraphs are rebuilt as real
  lists by `src/utils/wordPaste.js`). Familiar keys work: Ctrl/⌘+B/I/U,
  Ctrl/⌘+Z/Y, Ctrl/⌘+K for links, Ctrl/⌘+S to save, Ctrl/⌘+Alt+1–3 for headings,
  Tab/Shift+Tab to indent and nest lists, Enter in the title to start writing,
  Ctrl/⌘+Shift+F (or the toolbar button) for **full screen**, and Esc then Tab
  to leave the page. Full screen turns the editor into the whole window:
  toolbar and Save on top, the page in the middle, word count and save status
  at the bottom.
- **Autosave in the browser**: every change is kept in this browser's local
  storage (`src/utils/draftStore.js`) about half a second after typing stops,
  and immediately when the tab is hidden or closed. A refresh, crash, or
  accidental navigation never loses work: reopening the post (or the new
  draft's `/admin/posts/new?draft=…` address) restores it with a notice and a
  *Discard* option. The browser copy is cleared once the post is saved to the
  server. Copies live only on the browser where they were written.
- **Drafts**: an inbox of everything unpublished: drafts saved on the server,
  new posts that so far exist only in this browser, and unsaved browser
  changes to published posts. Rows open with a click; checkboxes (with
  *Select all*) allow bulk deletion. Deleting a published post's row only
  discards the browser changes; the live post stays.
- **Web addresses** are generated, never typed: `<first category, alphabetically>/<title>`,
  with `general` when no category is chosen (posts without a category are
  filed under the protected **General** category). Duplicate titles get `-2`,
  `-3`, and so on. The address follows the title while the post is a draft and
  stays fixed once it is first published, so shared links keep working.
- **Blogs**: every post (live, hidden, and drafts) with search, a status
  filter, and *Recently opened* posts. Each row offers *Edit*, *Download* (a
  Word `.docx` of the post as it is now, for backups; built in the browser by
  `src/utils/postDocx.js`, which loads the `docx` library only on click),
  *View* when live, *Hide* / *Show on blog*, and *Delete*.
- **Confirmations**: anything that changes the public blog or removes work
  asks first in the site's dialog style: *Publish* ("Publish to the
  internet?", naming the web address), *Update live post* (including Ctrl+S
  and full-screen Save on a live post), *Move to drafts*, *Hide*, *Show on
  blog*, *Delete*, *Restore*, *Delete forever*, and *Empty*. Saving a draft is
  never interrupted.
- **Schedule layout**: on desktop the calendar and the scheduling panel fill
  the window below the page title (to 16px above its bottom edge), so a whole
  month fits on screen; month rows share the height and each day shows as
  many posts as fit, with "+N more". In the panel only the draft list scrolls;
  its "Not scheduled (A–Z)" and "Already scheduled (by date)" headings stay
  pinned. Every inner scroll area hands off to the page at its end. Tablets
  and phones stack the calendar and panel in normal page flow.
- **Schedule**: a month/week/day calendar (Today, previous/next) showing
  scheduled posts (purple) and published posts (gold; hidden ones muted) beside
  a scheduling panel. Search and pick an unpublished draft, then set the date
  and time in **Central Time** (America/Chicago, so CST in winter and CDT in
  summer, matching Arkansas clocks). The date/time inputs and the calendar stay
  in sync both ways: typing moves the calendar to that date, and clicking a day
  (month) or half-hour slot (week/day) fills the inputs. A dashed preview shows
  where the post will land. Clicking a scheduled post loads it to reschedule or
  cancel; clicking a published post opens it. Scheduling, rescheduling, and
  cancelling are confirmed first. Times are stored in UTC
  (`shared/centralTime.js` converts, DST-safe). Because Pages has no scheduled
  jobs, the API publishes due drafts at the start of every request, using the
  scheduled time as the publish date, so the first visitor after that time
  sees the post. Publishing a draft manually, or deleting it, clears its
  schedule. Scheduled drafts show a *Scheduled* badge in Blogs, Drafts, and
  the editor; Blogs has a *Scheduled* filter and a *Move to drafts* action
  (unpublish) for published posts.
- **Hide**: a published post can be hidden from the blog without deleting it;
  it keeps its web address and first-publish date and can be shown again.
- **Recently deleted**: deleting moves a post here for 30 days, where it can
  be restored (published posts come back hidden, so nothing goes live again
  without a choice) or deleted forever, singly, in bulk, or all at once. Posts
  older than 30 days are removed automatically whenever the admin lists load
  (Pages Functions have no scheduled jobs).
- **Blog Settings**: create, rename, describe, and delete categories (with
  usage counts); edit the public blog's eyebrow, heading, introduction, and
  posts per page; edit your author byline.

### Sign-in and access control

Once signed in, the blog's footer strip shows **Admin page** (via
`GET /api/auth/status`, which always answers 200) instead of *Admin sign-in*.

Sign-in is restricted to blog administrators and authors, and the dialog says
so before anyone continues. *Continue with Google* goes through the server:

1. `GET /api/auth/google/start` stores a signed, 10-minute state/nonce cookie
   and redirects to Google with `prompt=select_account`, so Google always shows
   its account chooser, including **Use another account** to type an address.
2. `GET /api/auth/google/callback` checks the state, exchanges the code for an
   ID token using the client secret (server-side only), verifies the token's
   signature, issuer, audience, expiry, nonce, and verified email, then checks
   `ALLOWED_EMAILS`. Any other account is denied outright: no session and no
   database record, and `/admin?signin=not_authorized` explains why.
3. Allowed accounts get an 8-hour `HttpOnly; Secure; SameSite=Strict` session
   cookie. Every admin request re-checks `ALLOWED_EMAILS`, so removing an
   address revokes access on the next request. Writes also require JSON bodies
   and a same-origin `Origin` header.

### Database (D1, third normal form)

`migrations/0001_blog_schema.sql` defines `authors`, `posts`, `tags`,
`post_tags` (many-to-many), and a single-row `blog_settings`;
`0002_general_category_and_post_paths.sql` seeds General and moves addresses
to `category/title`; `0003_hidden_and_recently_deleted.sql` adds the nullable
`hidden_at` and `deleted_at` columns; `0004_scheduled_publishing.sql` adds
`scheduled_at`. Post bodies are stored as the editor's JSON document after
the server rebuilds it from an allow-list (`functions/_lib/richText.js`), which
drops scripts, styles, images, unknown elements, and unsafe links. Reading time
and fallback summaries are derived, not stored. D1 enforces foreign keys; deleting
a post or category removes its links. D1 is SQLite run by Cloudflare: one
shared database for every visitor, with automatic point-in-time restore (Time
Travel). Locally, Wrangler keeps it as a SQLite file under `.wrangler/state`.

### Configuration

| Name | Where | Purpose |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | secret | OAuth client ID (`….apps.googleusercontent.com`) |
| `GOOGLE_OAUTH_KEY` | secret | OAuth client **secret** (`GOCSPX-…`); used only by the callback |
| `ALLOWED_EMAILS` | secret | Comma-separated Google accounts allowed to sign in |
| `SESSION_SECRET` | secret | 32+ random characters that sign session cookies |
| `DB` | `wrangler.toml` | D1 binding to the `rfm-blog` database |

Locally these come from `.env` (see `.env.example`); `.env`, `.dev.vars`, and
`.wrangler/` are git-ignored. Generate a session secret with
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
If any secret is missing, sign-in fails closed with a "not configured" message.

### Google Cloud setup (once)

In Google Cloud Console, open **APIs & Services → Credentials**, edit the
OAuth 2.0 **Web application** client, and add every origin you sign in from
under **Authorized redirect URIs**:

```text
http://localhost:5173/api/auth/google/callback
http://localhost:8788/api/auth/google/callback
https://<your-pages-project>.pages.dev/api/auth/google/callback
https://<your-custom-domain>/api/auth/google/callback
```

Use `localhost` (not `127.0.0.1`) in the browser so the URI matches. While the
OAuth consent screen is in **Testing** status, Google also only lets listed
test users through, so add the authors there or publish the consent screen.

### Local development

```bash
npm ci
# .env: add GOOGLE_CLIENT_ID, GOOGLE_OAUTH_KEY, ALLOWED_EMAILS, SESSION_SECRET
npm run db:migrate:local
npm run build            # once: `dev:api` serves ./dist alongside the API
npm run dev:api          # terminal 1: API + local D1 on :8788
npm run dev              # terminal 2: Vite on :5173, proxying /api to :8788
```

Open `http://localhost:5173/blog`. The proxy keeps the browser's host, so the
OAuth redirect URI, cookies, and same-origin checks all use
`http://localhost:5173`.

### Cloudflare setup (once)

These steps follow Cloudflare's current D1 and Pages documentation.

1. `npx wrangler login`
2. `npx wrangler d1 create rfm-blog`. When Wrangler offers to add the binding
   for you, answer **No**, and paste the printed `database_id` into
   `wrangler.toml` instead (the binding there is already named `DB`).
3. Set `name` in `wrangler.toml` to your Pages project's name. With
   `pages_build_output_dir` present, `wrangler.toml` becomes the source of truth
   for the project's build output, compatibility date, and bindings.
4. `npm run db:migrate:remote` to create the tables in production.
5. Add the four secrets, either in the dashboard (**Workers & Pages → your
   project → Settings → Variables and Secrets**, choosing **Encrypt**) or with
   `npx wrangler pages secret put <NAME> --project-name <project>`. Set them
   before the deployment that uses them.
6. Redeploy: push to the production branch, or run
   `npm run build && npx wrangler pages deploy`.

Add future schema changes as new numbered files in `migrations/` and apply
them with `db:migrate:local` and `db:migrate:remote`.

### Tests

`tests/functions` runs the real handlers and the real migration against an
in-memory D1 stand-in built on Node's SQLite: Google token verification
(signature, claims, nonce), the allow-list denial, session cookies,
cross-site-request defenses, validation, atomic post and category updates, and
draft privacy, document sanitizing, and generated web addresses. `src/tests`
covers the Word paste cleaner (with real Word clipboard HTML), the live editor
(pasting into TipTap, toolbar formatting), document rendering, filtering, the
blog index, post pages, and the sign-in and admin flows.

