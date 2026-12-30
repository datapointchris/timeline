import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { applyMigrations, connectWithin } from '../db/apply-migrations.js'
import type { Connection } from '../db/connection.js'

const READY_SECONDS = 60
const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROOT = path.join(SERVER, '..')
const MIGRATIONS = path.join(SERVER, 'migrations')
const LOCAL_POSTGRES = path.join(SERVER, 'local-postgres')

function docker(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

/** The image and environment of docker-compose.yml's postgres service, the one place either is written. */
function composePostgres(): { image: string; environment: Record<string, string> } {
  const config = JSON.parse(
    docker(['compose', '--file', path.join(ROOT, 'docker-compose.yml'), 'config', '--format', 'json', '--no-interpolate']),
  )
  const service = config.services.postgres
  return { image: service.image, environment: service.environment }
}

/** Runs `work`, and removes the container if it throws, so a failed start leaves no Postgres behind. */
async function removedOnFailure<T>(container: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    docker(['rm', '--force', container])
    throw error
  }
}

/**
 * A Postgres in Docker at the compose service's image and environment, holding timeline's two roles and database
 * timeline_test, on a port of its own. Its data directory is a tmpfs, so it ends with the container. Its two
 * logins, and its id.
 */
async function startPostgres(): Promise<{ container: string; app: string; owner: string }> {
  const { image, environment } = composePostgres()
  const container = docker([
    'run',
    '--detach',
    '--rm',
    ...Object.entries(environment).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
    '--tmpfs',
    '/var/lib/postgresql/data',
    '--publish',
    '127.0.0.1::5432',
    image,
    ...['-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'],
  ])
  return removedOnFailure(container, async () => {
    // The entrypoint's first server listens on its socket alone, so TCP answers only from the server that stays.
    const deadline = performance.now() + READY_SECONDS * 1000
    while (true) {
      try {
        docker(['exec', container, 'pg_isready', '--quiet', '--host', '127.0.0.1', '--username', 'postgres'])
        break
      } catch (error) {
        if (performance.now() > deadline) {
          throw new Error(`the test Postgres accepted no connection within ${READY_SECONDS} s`, { cause: error })
        }
        await sleep(250)
      }
    }
    // Copied rather than mounted, so a Docker daemon that cannot see this machine's files still gets them.
    docker(['cp', LOCAL_POSTGRES, `${container}:/timeline-postgres`])
    docker(['exec', container, 'sh', '/timeline-postgres/initialize-databases.sh'])
    const address = docker(['port', container, '5432/tcp']).split('\n')[0]
    return {
      container,
      app: `postgres://timeline_app:timeline_app@${address}/timeline_test`,
      owner: `postgres://timeline:timeline@${address}/timeline_test`,
    }
  })
}

/** The node-postgres connection a URL names, with each part decoded. */
function connectionFromUrl(url: string): Connection {
  const parsed = new URL(url)
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.slice(1)),
  }
}

/** Applies the migrations as the owner, as the migrate Job does, and hands server/src/db the app role's login. */
async function migrateAndPointServerAt(appUrl: string, ownerUrl = appUrl): Promise<void> {
  const owner = await connectWithin(connectionFromUrl(ownerUrl), { log: () => {} })
  try {
    await applyMigrations({ client: owner, migrationsFolder: MIGRATIONS, log: () => {} })
  } finally {
    await owner.end()
  }

  const app = connectionFromUrl(appUrl)
  process.env.POSTGRES_HOST = app.host
  process.env.POSTGRES_PORT = String(app.port)
  process.env.POSTGRES_USERNAME = app.user
  process.env.POSTGRES_PASSWORD = app.password
  process.env.POSTGRES_DB = app.database
}

/**
 * Vitest's global setup. TEST_DATABASE_URL names the database and the app role's login where a run provides one,
 * and TEST_MIGRATION_DATABASE_URL the owner's, which defaults to the same login. Where neither is set it starts a
 * Postgres of its own, and stops it after the suite. Either way the POSTGRES_* variables it sets replace any the
 * shell held, because src/test/setup.ts deletes every row before each test.
 */
export default async function setup(): Promise<(() => void) | undefined> {
  if (process.env.TEST_DATABASE_URL) {
    await migrateAndPointServerAt(process.env.TEST_DATABASE_URL, process.env.TEST_MIGRATION_DATABASE_URL)
    return undefined
  }
  const started = await startPostgres()
  await removedOnFailure(started.container, () => migrateAndPointServerAt(started.app, started.owner))
  return () => {
    docker(['rm', '--force', started.container])
  }
}
