# timeline

A web app for placing books, people, events and ideas on one timeline, and for recording how they
bear on each other. A plain timeline says when each thing happened. This one also records which
entry led to which, as typed relationships readable from either end.

It is a Vue 3 single-page app, an Express API and one SQLite file. The code sits in three npm
workspaces. `client` is the app, `server` is the API, and `shared` holds the TypeScript types both
use. In production one Node container serves the API and the built app together.

## Install

```bash
git clone https://github.com/datapointchris/timeline
cd timeline
npm ci       # one lockfile at the root installs client, server and shared
```

It needs the Node major that `.nvmrc` names, and `cat .nvmrc` prints it. Docker is needed only for
the container. `task setup` runs the same `npm ci`. Task is optional, because its tasks wrap npm
scripts and `docker compose` commands. `task --list` is the index of what can be run.

## Starting from scratch

In a fresh clone, after `npm ci`:

```bash
npm --prefix server run db:seed   # create and migrate data/timeline.db, then replace its rows with samples
npm run dev                       # API on :3000, Vite on :5173 proxying /api to it, both reload on edit
curl localhost:5173/api/ready     # {"status":"ready","database":"connected",...}, through the proxy
```

Then open <http://localhost:5173>. The sample events are on the timeline.

`data/` is gitignored. `TIMELINE_DATABASE_PATH` puts the file anywhere else. The database runs in WAL mode,
so SQLite keeps `timeline.db-wal` and `timeline.db-shm` beside it.

`db:seed` deletes every event, tag, relationship and media row before it inserts the samples. A
second run resets the database. It never adds a second copy. Point it only at a database you can
lose.

The server applies pending migrations every time it starts, and the seed does too. A fresh database
needs no separate schema step.

The proof is `/api/ready`, not `/api/health`. `/api/health` answers 200 whatever state the database
is in. `/api/ready` runs a query and answers 503 when it fails.

## The data — events on one axis, relationships stored once and read from both ends

An event is anything placed in time: a book, a person, a movement, an invention. Its `id` is a short
unique name its author types into the form, like `french-revolution`. The id is also the event's
address, `/event/<id>`. The API answers 409 to a second event with the same id.

Dates are text. `date_start` and `date_end` take `1886` or `1886-07-04`. `is_bce` marks the era, so
470 BCE is `470` with the flag set, never `-470`. `date_precision` records how sure the date is, from
`exact` to `uncertain`. `date_display` overrides the printed date in every view, as in
`c. 500 BCE`. The timeline pans from 1000 BCE to 2100 CE.

An event's `details` are rich text, written in a TipTap editor and stored as HTML. Tags are free
names, which the server stores trimmed and in lowercase. A tag is created the first time an event
uses it.

A relationship is stored once, from a source event to a target, with a type and optional notes.
Reading an event returns both directions. Outgoing links arrive as `relationships`. Incoming links
arrive as `inverse_relationships`, relabeled with the inverse type. So a stored `influenced_by` from
_Beyond Good and Evil_ to _The World as Will and Representation_ reads as `influenced` from the
second. The API refuses a relationship in these cases, and `server/src/routes/relationships.ts`
maps each to its status and error code:

- one missing its `source_id`, `target_id` or `type`, with 400
- one whose type is not in the fixed vocabulary, with 400 `invalid_relationship_type`
- one from an event to itself, with 400 `self_relationship`
- a repeat of the same source, target and type, with 409 `duplicate`
- one whose source or target does not exist, with 404 `not_found`

Deleting an event deletes its relationships, its tag links and its media. SQLite enforces the
foreign keys on every connection.

The event types, date precisions and relationship types are fixed vocabularies.
`server/src/db/schema.ts` declares each one. `shared/src/types.ts` carries the same lists, plus the
inverse relationship types. `server/src/services/events.service.ts` maps each relationship type to
its inverse.

The home page draws the events on a zoomable timeline, or as a list. Selecting an event opens its
details beside any already open, so several read side by side.

## The API — JSON under `/api`, with no login of its own

```bash
curl localhost:3000/api/events                        # every event; ?type= and ?tag= narrow it
curl 'localhost:3000/api/events?after=-500&before=0'  # events from 500 BCE through 1 BCE
curl 'localhost:3000/api/events/search?q=revolution'  # substring match on title, summary and details; ?type= and ?tag= narrow it
curl localhost:3000/api/events/french-revolution      # one event, its tags, media and links both ways
curl localhost:3000/api/tags                          # every tag
```

Lists come back in date order. `after` and `before` take a year and include it, with a BCE year
negative. An event's year is the leading number of its `date_start`.

Events are written with `POST`, `PUT` and `DELETE` under `/api/events`. A tag is added with `POST
/api/tags/events/<id>/tags`, and a relationship with `POST /api/relationships`. `server/src/routes/`
holds every route. An event read carries a `media` list, and no route writes to it.

A write body may name only the fields its route reads. Any other field is refused before anything
is written, with 422, code `unknown_field`, and `field` naming it. A misspelled field is therefore an
error rather than a change silently left out.

The app has no login. Anything that can reach the port can create, edit and delete events. Put an
authenticating proxy in front of it before it faces a network.

Outside production the server sends permissive CORS headers. In production it sends none, because
the API and the app share one origin.

## The schema — written in Drizzle, queried in raw SQL, migrated on every start

```bash
# after editing server/src/db/schema.ts
npm --prefix server run db:generate   # write the next SQL migration under server/migrations/
```

Commit the generated SQL with the schema change. The next server start applies it, and records it in
the `__drizzle_migrations` table.

Never run `drizzle-kit push`. It changes the database without writing that ledger. When a generated
migration later makes the same change, the server start that applies it fails.

A migration is never edited once it is on `main`. A database that already applied a migration never
runs a later version of the same file. A fix goes in a migration of its own.

Drizzle owns the schema and the migrations, and nothing more. The services in
`server/src/services/` query through better-sqlite3's `db.prepare(...)`. Both share one connection.
Any query may use either style. One service file keeps to one style.

`server/migrations/0000_goofy_spectrum.sql` is the one migration edited by hand. Its `IF NOT EXISTS`
clauses let it apply to a database whose tables already exist. Each migration generated after it
stays as drizzle-kit wrote it.

## The container — the production image, run from this checkout before it ships

```bash
cp .env.example .env      # the container's settings; container:start refuses to run without it
task container:start      # build the image from this checkout, run it on :3000, wait until healthy
curl localhost:3000/api/ready
task container:stop
```

`container:start` runs `docker-compose.local.yml`. It mounts `./data`, which holds the database
`npm run dev` uses, and applies any pending migrations to it on start. The image runs the server at
uid 10035. The local run passes your own uid instead, so the server can write the `./data` you own.
In production, the host directory mounted at `/app/data` has to be owned by 10035. It takes port 3000, so stop
`npm run dev` first. Its logs are `docker compose -f docker-compose.local.yml logs -f`.

The `.env` is required because `docker-compose.local.yml` reads the container's settings from it. The
image sets `TIMELINE_MIGRATIONS_DIR` itself, to the directory where the Dockerfile copies the
migrations. `.env.example` holds the container's settings, each under a comment that describes it. The
server refuses to start while the retired `DATABASE_PATH` names a different path from
`TIMELINE_DATABASE_PATH`.

With `NODE_ENV=production` the server also serves the built app. The `/api` routes come first, so an
API path always wins over a static file. Any other path returns `index.html`, and the client router
takes it from there. Logs are JSON in production and colorized text otherwise.

The runtime image holds the compiled server, the built client, the migrations and the production
`node_modules`. It holds no `shared/`. Every server import from `shared` is `import type`, which
TypeScript erases at compile. So the server may import only types from `shared`.

The image's `HEALTHCHECK` probes `/api/health`. A container whose database is failing stays healthy
and answers 503 on `/api/ready`.

Every push to `main` runs the checks, then publishes `ghcr.io/datapointchris/timeline` tagged
`latest`, `sha-<7>` and `sha-<12>`, each the commit's first characters. The image is public.
`docker-compose.yml` is the production deployment, with the image named by repository alone. No task
or npm script starts it, and production never runs it as committed. The `docker-compose-config`
pre-commit hook checks that it parses. The deployment sends traces to the host's collector at
`host.docker.internal:4318`, which `extra_hosts` maps to the Docker bridge.

The same run publishes the deploy directory, `ghcr.io/datapointchris/timeline/deploy:sha-<12>`. It
holds one file, `docker-compose.yml`, with the image line naming the image that run pushed by digest.
The production host pulls that version and runs its compose file, so what is running is always one
named release, and a rollback deploys an earlier `sha-<12>`.
reusable-workflows' `webapp-deploy.yml` renders and pushes it with ORAS, then pulls it back and
compares it byte for byte. A published version is never replaced. A re-run finds the image and the directory
already published, builds nothing, and fails if the directory it renders differs from the one
published.

```bash
oras pull ghcr.io/datapointchris/timeline/deploy:sha-<12>
```

### A release publishes signed manifests for k3s

`.github/workflows/release.yml` runs on the same push as `docker-publish.yml`. Where the commits
since the last version call for one, go-semantic-release cuts `v<semver>`, and the line starts at
`v1.0.0`. A `ci:` or `chore:` push cuts none. The release then pushes `deploy/` as
`ghcr.io/datapointchris/timeline/manifests:<semver>`, with the image pinned by digest, for a Flux
OCIRepository on k3s to follow by semver range.

- **The release builds its own image, `timeline:<semver>`.** `docker-publish.yml` pushes
  `timeline:sha-<12>` on the same push. So neither workflow moves a tag that the other pinned by
  digest.
- **`release/pin-manifests`** copies `deploy/`, names the image `timeline` by its digest with
  `kustomize edit set image`, and labels every object with the version. It builds each path, so a
  path that will not build fails the release. It refuses the committed zero digest.
- **The artifact goes up as `unsigned-<semver>`, is signed, and only then is tagged `<semver>`.** A
  deployment following the range never sees a version before its signature exists.
- **The image and the manifests are signed keylessly with `cosign sign`.** The certificate names
  `release.yml` on `refs/heads/main`, so a verifier admits only this workflow's releases on main.
- **`release/install-tools`** downloads flux, kustomize and cosign for the runner's architecture,
  each checked against a pinned SHA-256. flux follows the version the cluster runs.

```bash
cosign verify \
  --certificate-identity https://github.com/datapointchris/timeline/.github/workflows/release.yml@refs/heads/main \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/datapointchris/timeline/manifests:<semver>
```

`deploy/app/` holds the server's Deployment, Service and volume claim. They repeat the image's uid,
port, routes and data mount, so a change to one of those edits them too. The cluster declares the
namespace, the route and the account that applies them, so none of those is here.

## Tracing — off until `OTEL_EXPORTER_OTLP_ENDPOINT` names a collector

```bash
npm run build
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 npm start
```

`npm start` and the image both start Node with `--import` of `server/dist/tracing/register.js`.
Where `OTEL_EXPORTER_OTLP_ENDPOINT` is unset, that file loads nothing and the server runs untraced.

Where it is set, `server/src/tracing/start.ts` starts the OpenTelemetry Node SDK with the HTTP
and Express instrumentations, ahead of the server's own modules. Each request becomes a server
span, exported over OTLP/HTTP as protobuf. The span is named by its method and the Express route
that answered it, such as `GET /api/events/:id`, which it also carries as `http.route`. A request
no API route matches is named for the catch-all that answers it. The API's 404 gives `GET /api`,
and the client app's fallback in production gives `GET *`. A static asset keeps the bare method.
Express's middleware, routers and handlers make no spans of their own. `/api/health` makes no span, because the container's healthcheck calls it every 30
seconds. The SDK also exports the instrumentation's request-duration metrics, unless
`OTEL_METRICS_EXPORTER=none`. The standard `OTEL_*` variables configure the rest.
`OTEL_SERVICE_NAME` replaces the default name, `timeline`.

On `SIGTERM` or `SIGINT` the server drains its requests, then shuts the SDK down, which exports
the spans and metrics still batched before the process exits.

A request carrying a W3C `traceparent` header continues the caller's trace, so its span is the
caller's child. Every member of its `baggage` header is copied onto the span as an attribute.

`OTEL_TRACES_EXPORTER` and `OTEL_EXPORTER_OTLP_PROTOCOL` have no effect on traces. `start.ts`
names its own span processors, and the SDK then builds none from those variables.

## Checks — only the server has tests, and they run in memory

```bash
npm test      # the server's suite, on an in-memory database whatever TIMELINE_DATABASE_PATH names
task lint     # eslint, prettier --check and every workspace's type check, writing nothing
task format   # apply the lint autofixes, then prettier --write
```
