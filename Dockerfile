# syntax=docker/dockerfile:1.7
# Both installs below start from this stage: the native build tools and the dependency manifests.
FROM node:24-alpine AS toolchain
WORKDIR /app

# better-sqlite3 needs python/make/g++ at install time for native compilation
RUN apk add --no-cache python3 make g++

# The lockfile and per-workspace package.json files only, so the install layers
# only invalidate when dependencies change, not on every source edit.
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
COPY shared/package.json shared/

# Build all workspaces. shared is type-only (its build is a no-op echo),
# server compiles via tsc to server/dist, client builds the Vite SPA to client/dist.
FROM toolchain AS builder
RUN npm ci
COPY . .
RUN npm run build

# The server workspace's production dependencies, and nothing else. The client
# reaches the image as the built SPA, so its own packages (Vue, the editor and
# what they pull in) would sit in node_modules unread by anything that runs.
# This stage's manifest declares the server as the only workspace. npm decides
# which packages are dev-only across every declared workspace. A package that
# the server reaches only through a dev tool, such as postcss through vitest
# and vite, is a production package of the client's Vue. With the client
# declared, --omit=dev would keep it. The lockfile still fixes every version,
# and npm ci prunes the client's entries as unused.
# The tree is hoisted to /app/node_modules, where the server resolves it.
FROM toolchain AS server-dependencies
RUN npm pkg set --json 'workspaces=["server"]' \
  && npm ci --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

# node's alpine tag is rebuilt on its own schedule, so it can trail Alpine's
# security fixes for its OS packages, busybox among them. Upgrading here takes
# every published fix at each build.
# The server starts with node alone, so the runtime holds none of the package
# managers node's image ships: npm, npx, corepack and yarn, with the packages
# bundled inside them. Nothing in the container runs them.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
  /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
  /opt/yarn-v* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Copy only the runtime artifacts. Notes:
#  - shared/ is intentionally absent: every server import from 'shared' is
#    `import type` which TypeScript erases at emit, so the runtime bundle has
#    zero references to the shared package.
#  - migrations live at /app/migrations, the TIMELINE_MIGRATIONS_DIR value that
#    .env.example sets for the container's env file. The server's own default,
#    two levels above server/dist, would look in /app/server/migrations.
#  - client-dist is at /app/client-dist to match the default TIMELINE_STATIC_DIR in
#    server/src/index.ts.
COPY --from=server-dependencies /app/node_modules ./node_modules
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
