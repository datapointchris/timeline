# Timeline App

Interactive historical timeline with relationship mapping. `README.md` is the reference for the
data model, the API, the schema and migrations, the container and the checks. The rules below are
the constraints to keep when changing the repo.

## Critical Rules

- **NEVER commit `data/timeline.db`** — gitignored. The dev DB is local-only.
  Production data lives at `/var/db/timeline/timeline.db` on the production host
  and never enters the image or the deploy artifact.
- **Never edit a migration under `server/migrations/` once it is on main.** Fix forward with a new
  one.
- **Schema changes go through `npm --prefix server run db:generate`** after editing
  `server/src/db/schema.ts`, and the generated SQL is committed with them.
- **Never add `IF NOT EXISTS` to a new migration.** `0000_goofy_spectrum.sql` is the one hand-edited
  exception. README § "The schema" says why.
- **One service file keeps to one query style**, Drizzle or `db.prepare(...)`. README § "The schema"
  describes the split.
- **The server imports only types from `shared`.** The runtime image ships no `shared/`. README §
  "The container" describes the layout.

## The database is the one external effect, and it has one door

The server's only effect outside the process is its SQLite database. `server/src/db/index.ts` opens
the one connection, `db`, and owns everything that touches it outside a query: the path, the
pragmas, the migrations, the readiness check `isDatabaseReady` and closing. A transaction attaches
through `db.transaction`, and tests get an in-memory database from the same module.

- **Only `server/src/services/*.service.ts` query `db`.** Routes and `app.ts` call a service or a
  function from `db/index.ts`, never `db` itself.
- **Three files reach `db` directly, each for its own reason:**
  - `server/src/db/seed.ts` empties the tables and writes the sample data.
  - `server/src/test/setup.ts` empties every table before each test.
  - `server/src/app.test.ts` makes `db.prepare` throw, to test the readiness route's failure answer.

## The editor and the timeline packages are accepted, and each runs with the page's full reach

The four `@tiptap` packages and `vis-timeline` with `vis-data` run in the browser, inside the app's
own page. The app has no login, and its page carries no content security policy. So code in either
one could call every `/api` route and send what it read to any host.

- **What each is given.**
  - TipTap is imported only by `client/src/components/EventForm.vue`. It holds the `details` text of
    the event being written, and hands it back as HTML.
  - `vis-timeline` is imported only by `client/src/components/Timeline.vue`. It holds the id, title
    and dates of each event drawn.
- **Why each is accepted.**
  - TipTap gives formatted text whose HTML comes from a fixed schema. A plain textarea keeps no
    formatting. A hand-built editable element would take whatever markup a paste brings.
  - `vis-timeline` pans and zooms from BCE to modern dates, and stacks the events that overlap. No
    browser control does that, and a hosted timeline would hand every event to its vendor.
- **The blast radius of one leak.** Whoever receives it gets every event, tag and relationship. The
  same code could also edit or delete them, so the database backup is the way back. The page holds
  no credential of the app's own.
- **What bounds it.** `package-lock.json` fixes each version by its hash, and `npm ci` installs only
  those. No file that npm installs for `@tiptap` 3.14.0, `vis-timeline` 8.5.0 or `vis-data` 8.0.3
  names `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` or `EventSource`. Repeat this search
  when a version moves:

  ```bash
  rg --no-ignore -l 'fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource' \
    node_modules/@tiptap node_modules/vis-timeline node_modules/vis-data
  ```

**TipTap does not sanitize stored `details`.** The API stores the HTML that a write sends, and
`SlideOver.vue` and `EventDetailPage.vue` render it with `v-html`. So anyone who can write an event
can run a script in the page of whoever opens it.

## Deployment

**Production runs behind an authenticating reverse proxy.**
Pushes to `main` auto-deploy via GHA → ghcr.io → webhook. The release pushes the image and the
deploy directory `timeline/deploy:sha-<12>`, whose `docker-compose.yml` names the image by digest.
The production host pulls that directory and runs its compose file, never the repo's own.

- **`docker-compose.yml` keeps exactly one `image:` line, with no tag.**
  reusable-workflows' `webapp-deploy.yml` writes the pushed digest into it. The render fails where
  no line or two lines read `ghcr.io/datapointchris/timeline`, or another line names no tag.
- **The Node major in `.nvmrc` and both `Dockerfile` `FROM` lines change together.** Those files
  hold the version.
- **`deploy/app/` holds the manifests that `release.yml` publishes** as
  `timeline/manifests:<semver>`, signed, for k3s. Nothing applies them yet. They repeat the image's
  uid, port, routes and data mount, so a change to one of those edits them too. README § "A release
  publishes signed manifests for k3s" has the release.
- **SQLite snapshots must use `sqlite3 .backup`**, never a raw `cp`, because the database runs in
  WAL mode and a copy can tear a page.
