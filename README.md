# timeline

A web app for placing books, people, events and ideas on one timeline, and for recording how they
bear on each other. A plain timeline says when each thing happened. This one also records which
entry led to which, as typed relationships readable from either end.

It is a Vue 3 single-page app and an Express API over Postgres. The code sits in three npm
workspaces. `client` is the app, `server` is the API, and `shared` holds the TypeScript types both
use. In production one Node container serves the API and the built app together.

## Install

```bash
git clone https://github.com/datapointchris/timeline
cd timeline
npm ci       # one lockfile at the root installs client, server and shared
```

It needs the Node major that `.nvmrc` names, and `cat .nvmrc` prints it. Docker runs the local
Postgres, the test suite's own Postgres and the container. `task setup` runs the same `npm ci`. Task is optional, because its tasks wrap npm
scripts and `docker compose` commands. `task --list` is the index of what can be run.

## Starting from scratch

In a fresh clone, after `npm ci`:

```bash
task db:seed                    # start the local Postgres, migrate it, then replace its rows with samples
task dev                        # API on :3000, Vite on :5173 proxying /api to it, both reload on edit
curl localhost:5173/api/ready   # {"status":"ready","database":"reached",...}, through the proxy
```

Then open <http://localhost:5173>. The sample events are on the timeline.

`task db:up` starts the `postgres` service of `docker-compose.yml` on `127.0.0.1:5436`, at the image
production runs. Its first start makes timeline's two roles and two databases, with the grants
production gives them. Role `timeline` owns databases `timeline` and `timeline_test` and runs the
migrations. Role `timeline_app` reads and writes rows and changes no schema, and the server logs in
as it. `server/local-postgres/` holds the SQL that the first start runs. The data lives in the
compose volume `postgres`, which `docker compose down --volumes` removes.

The server reads its login from `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USERNAME`,
`POSTGRES_PASSWORD` and `POSTGRES_DB`, and refuses to start while any of them is unset. `task dev`
sets them to the local app role. `.env.example` lists every variable the server reads.

`db:seed` deletes every event, tag, relationship and media row before it inserts the samples. A
second run resets the database. It never adds a second copy. Point it only at a database you can
lose.

The server never changes the schema. `task db:migrate` applies each pending migration as the owner,
and `task dev` and `task db:seed` run it first.

The proof is `/api/ready`, not `/api/health`. `/api/health` answers 200 whatever state the database
is in. `/api/ready` answers 503 until the server's first query succeeds, and 200 from then on. A
later outage is answered per request: a route whose query cannot reach the database answers 503
with code `database_unavailable`.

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

Deleting an event deletes its relationships, its tag links and its media, through the foreign keys'
`ON DELETE CASCADE`.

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
negative. An event's year is the leading number of its `date_start`, after any spaces and with its
sign. A `date_start` that opens with no digit, such as `c. 1500`, reads as year 0, and an event with
no date comes first. Events in one year order by `date_start` as bytes, then by when they were
written.

Events are written with `POST`, `PUT` and `DELETE` under `/api/events`. A tag is added with `POST
/api/tags/events/<id>/tags`, and a relationship with `POST /api/relationships`. `server/src/routes/`
holds every route. An event read carries a `media` list, and no route writes to it.

A `PUT` changes only the fields its body names, and its body must carry `updated_at` as the event
read gave it. Where the event was written after that read, the `PUT` is refused with 409, code
`event_changed`, and nothing is written. So a page left open cannot overwrite a newer edit, and its
writer reloads the event before editing again.

A write body may name only the fields its route reads. Any other field is refused before anything
is written, with 422, code `unknown_field`, and `field` naming it. A misspelled field is therefore an
error rather than a change silently left out.

The app has no login. Anything that can reach the port can create, edit and delete events. Put an
authenticating proxy in front of it before it faces a network.

Outside production the server sends permissive CORS headers. In production it sends none, because
the API and the app share one origin.

## The schema — written in Drizzle, migrated by its own step before the server starts

```bash
# after editing server/src/db/schema.ts
task db:generate   # write the next SQL migration under server/migrations/, with its unneeded quotes removed
task db:migrate    # apply it to the local Postgres, as the owner
```

Commit the generated SQL with the schema change. `server/src/db/apply-migrations.ts` applies every
pending migration in one transaction, and records each in `drizzle.__drizzle_migrations`. In
production it runs as the `timeline-migrate` Job in `deploy/migrate/`, before the release's server
rolls out. So each migration keeps the release before it working, because the old server serves on
the new schema while the new one starts.

drizzle-kit quotes every identifier, and the `sqlfluff-lint` hook refuses a quote that is not needed.
`db:generate` runs sqlfluff's fix for that rule alone, at the release the hook pins.

Never run `drizzle-kit push`. It builds tables without the journal the migrate step reads.
`server/drizzle.config.ts` names no database, so push has nowhere to write.

A migration is never edited once it is on `main`. A database that already applied a migration never
runs a later version of the same file. A fix goes in a migration of its own.

The services in `server/src/services/` query through Drizzle's builder, with a `sql` fragment where
the builder has no form, as in the chronological sort. Every list names its order, because Postgres
returns rows in no fixed order. Text sorts with `COLLATE "C"`, by byte, whatever the database's
locale. A service takes an `Executor`, the pool or one transaction's connection, where a caller
composes writes into one transaction.

Table and column names match a SQLite dump of this app's rows, which the cluster's load Job copies in
column for column. Renaming one breaks that load. `is_bce` is a boolean, the
timestamps are `timestamptz`, and the API returns them in ISO 8601. `date_start` and `date_end` are
text, because a historical date may be a year, a month, a day or free text.

## The container — the production image, run from this checkout before it ships

```bash
task container:start      # build the image, migrate the local Postgres, serve on :3000, wait until healthy
curl localhost:3000/api/ready
task container:stop
```

`docker-compose.yml` is the local stack, with three services. `postgres` is the database `task dev`
uses. `migrate` runs the image's `node server/dist/db/apply-migrations.js` as the owner and exits,
as the migrate Job does. `timeline` starts once that succeeds, as the app role, on port 3000, so stop
`npm run dev` first. Its logs are `docker compose logs -f timeline`. The image runs the server at
uid 10035, and it writes no file.

The image sets `TIMELINE_MIGRATIONS_DIR` itself, to the directory where the Dockerfile copies the
migrations.

With `NODE_ENV=production` the server also serves the built app. The `/api` routes come first, so an
API path always wins over a static file. Any other path returns `index.html`, and the client router
takes it from there. Logs are JSON in production and colorized text otherwise.

The runtime image holds the compiled server, the built client, the migrations and the production
`node_modules`. It holds no `shared/`. Every server import from `shared` is `import type`, which
TypeScript erases at compile. So the server may import only types from `shared`.

The image's `HEALTHCHECK` probes `/api/health`. A container that has not yet reached its database
stays healthy and answers 503 on `/api/ready`.

### A release publishes signed manifests for k3s

`.github/workflows/release.yml` runs on each push to `main`. Where the commits since the last version
call for one, go-semantic-release cuts `v<semver>`, and the line starts at
`v1.0.0`. A `ci:` or `chore:` push cuts none. The release then pushes `deploy/` as
`ghcr.io/datapointchris/timeline/manifests:<semver>`, with the image pinned by digest, for a Flux
OCIRepository on k3s to follow by semver range.

- **The release builds and pushes the image, `ghcr.io/datapointchris/timeline:<semver>`.** The image
  is public.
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

The artifact holds two paths, which the cluster applies in order:

- **`deploy/migrate/`** holds Job `timeline-migrate`, which runs the release's migrations as the
  owner, from Secret `postgres`. Flux's force annotation replaces the Job when a release changes its
  image, and that runs the next migration.
- **`deploy/app/`** holds the server's Deployment and Service. The server logs in as the app role
  from Secret `postgres-app`, and reads its settings from ConfigMap `timeline-settings`. A release
  rolls out with the new pod ready before the old one stops.

Both repeat the image's uid, port, routes and entry points, so a change to one of those edits them
too. The cluster declares the namespace, both Secrets, the settings, the route and the account that
applies them, so none of those is here.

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

## Checks — only the server has tests, and they run on a Postgres they start

```bash
npm test      # the server's suite, on a Postgres in Docker that the suite starts and removes
task lint     # eslint, prettier --check and every workspace's type check, writing nothing
task format   # apply the lint autofixes, then prettier --write
```

`server/src/test/start-postgres.ts` starts a Postgres at the image and environment of
`docker-compose.yml`'s `postgres` service, with its data on a tmpfs. It makes the same two roles and
grants as the local stack, applies the migrations as the owner, and runs the suite as the app role
on database `timeline_test`. So a query that the app role may not run fails in the suite. Each test
starts from empty tables. `TEST_DATABASE_URL` names another database and the app role's login, and
`TEST_MIGRATION_DATABASE_URL` the owner's. Either one skips the start.
