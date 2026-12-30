# Timeline App

Interactive historical timeline with relationship mapping. `README.md` is the reference for the
data model, the API, the schema and migrations, the container and the checks. The rules below are
the constraints to keep when changing the repo.

## Critical Rules

- **Never commit a SQLite file or dump** (`*.db`, `*.db.gz`, `data/`), because its rows are personal
  records. `.gitignore` and `.dockerignore` keep them out of the repo and the image.
- **Never edit a migration under `server/migrations/` once it is on main.** Fix forward with a new
  one.
- **Schema changes go through `task db:generate`** after editing `server/src/db/schema.ts`, and the
  generated SQL is committed with them. It removes the quotes the `sqlfluff-lint` hook refuses.
- **A migration keeps the release before it working.** The migrate Job applies it while the old
  server still serves, so a column is added before a reader needs it and dropped after none does.
- **Every list query names its order, and text sorts with `COLLATE "C"`.** Postgres returns rows in
  no fixed order, and a database's locale would otherwise decide how text sorts.
- **The server imports only types from `shared`.** The runtime image ships no `shared/`. README §
  "The container" describes the layout.

## The database is the one external effect, and it has one door

The server's only effect outside the process is its Postgres database. `server/src/db/index.ts` opens
the one pool, `db`, and owns everything that touches it outside a query: the login from
`POSTGRES_*`, the readiness check `isDatabaseReady` and closing. A transaction attaches through
`db.transaction`, and a service that composes writes takes its `Executor`. The server logs in as the
app role and never changes the schema. `server/src/db/apply-migrations.ts` alone does, as the owner,
from the migrate Job, `task db:migrate` and the suite's global setup.

- **Only `server/src/services/*.service.ts` query `db`.** Routes and `app.ts` call a service or a
  function from `db/index.ts`, never `db` itself.
- **Three files reach `db` directly, each for its own reason:**
  - `server/src/db/seed.ts` empties the tables and writes the sample data.
  - `server/src/test/setup.ts` empties every table before each test.
  - `server/src/app.test.ts` makes `db.execute` and `db.select` fail, to test the readiness route and a
    route's answer when the database cannot answer.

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

**Production runs on k3s behind an authenticating reverse proxy.** A push to `main` whose commits
call for a version runs `release.yml`, which pushes the image `timeline:<semver>` and the manifests
`timeline/manifests:<semver>` to ghcr.io, both signed. Flux follows the manifests by semver range,
runs `deploy/migrate/`'s Job, then rolls out `deploy/app/`.

- **`deploy/` names no namespace, Secret value, host or address.** The cluster supplies the
  namespace, Secrets `postgres` and `postgres-app`, ConfigMap `timeline-settings` and the route.
- **`deploy/` repeats the image's uid, port, routes and entry points,** so a change to one of those
  edits them too. README § "A release publishes signed manifests for k3s" has the release.
- **The Node major in `.nvmrc` and both `Dockerfile` `FROM` lines change together.** Those files
  hold the version.
- **`docker-compose.yml` is the local stack, and production never runs it.** The suite reads its
  `postgres` service's image and environment, so that image is the one production runs.
