# syntax=docker/dockerfile:1.7
FROM node:24-alpine AS builder
WORKDIR /app

# better-sqlite3 needs python/make/g++ at install time for native compilation
RUN apk add --no-cache python3 make g++

# Install deps with the lockfile and per-workspace package.json files only,
# so this layer only invalidates when dependencies change, not on every source edit.
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
COPY shared/package.json shared/
RUN npm ci

# Build all workspaces. shared is type-only (its build is a no-op echo),
# server compiles via tsc to server/dist, client builds the Vite SPA to client/dist.
COPY . .
# Pruning in the same layer as the build keeps the dev dependencies out of the
# image rather than leaving them in an earlier layer for a later one to hide.
# The prune produces a single hoisted node_modules tree the runtime stage can
# copy without re-running npm.
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

# Copy only the runtime artifacts. Notes:
#  - shared/ is intentionally absent: every server import from 'shared' is
#    `import type` which TypeScript erases at emit, so the runtime bundle has
#    zero references to the shared package.
#  - migrations live at /app/migrations, the MIGRATIONS_FOLDER value that
#    .env.example sets for the container's env file. The server's own default,
#    two levels above server/dist, would look in /app/server/migrations.
#  - client-dist is at /app/client-dist to match the default STATIC_DIR in
#    server/src/index.ts.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/migrations ./migrations
COPY --from=builder /app/server/package.json ./server/package.json
COPY --from=builder /app/client/dist ./client-dist
COPY --from=builder /app/package.json ./package.json

# The server runs at uid 10035, a uid of its own. node's image ships a `node` user at 1000, which
# is usually a person's login on the host, so the server never runs as `node`. The host directory
# mounted at /app/data has to be owned by 10035.
RUN addgroup -S -g 10035 timeline \
  && adduser -S -D -H -u 10035 -G timeline -s /sbin/nologin timeline \
  && mkdir -p /app/data \
  && chown 10035:10035 /app/data
USER 10035:10035

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --retries=3 --start-period=20s \
  CMD ["wget", "-qO-", "http://localhost:3000/api/health"]
# The tracing setup loads ahead of the server's modules, so its HTTP instrumentation can patch
# node:http before express imports it. Without OTEL_EXPORTER_OTLP_ENDPOINT it loads nothing.
CMD ["node", "--import", "./server/dist/tracing/register.js", "server/dist/index.js"]
