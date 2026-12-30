// Applies each migration in TIMELINE_MIGRATIONS_DIR that the database lacks, logged in as the database's owner
// from the POSTGRES_* variables. The migrate Job runs this before a release's server starts, and the test suite
// runs it against the Postgres it starts.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import pg from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { connectionFromEnvironment, type Connection } from './connection.js'

// k3s's policy controller lets a new pod's address through a moment after the pod starts, so the server refuses
// the Job's first tries.
const CONNECT_SECONDS = 60
const RETRY_SECONDS = 1
const ATTEMPT_SECONDS = 5

// The migrations beside a source checkout's server/. The image names its own copy in TIMELINE_MIGRATIONS_DIR.
const CHECKOUT_MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations')

type Log = (line: string) => void

/** A client connected to `connection`, after retrying for up to `seconds`. */
export async function connectWithin(
  connection: Connection,
  { seconds = CONNECT_SECONDS, log = console.log }: { seconds?: number; log?: Log } = {},
): Promise<pg.Client> {
  const started = performance.now()
  for (let attempt = 1; ; attempt++) {
    const client = new pg.Client({ ...connection, connectionTimeoutMillis: ATTEMPT_SECONDS * 1000 })
    try {
      await client.connect()
      const elapsed = ((performance.now() - started) / 1000).toFixed(1)
      log(
        `Connected to ${connection.host}:${connection.port}/${connection.database} as ${connection.user} on attempt ${attempt}, after ${elapsed} s.`,
      )
      return client
    } catch (error) {
      await client.end().catch(() => {})
      const waited = (performance.now() - started) / 1000
      if (waited + RETRY_SECONDS > seconds) {
        const reason = error instanceof Error ? error.message : String(error)
        throw new Error(
          `${connection.host}:${connection.port} accepted no connection in ${attempt} attempts over ${waited.toFixed(0)} s: ${reason}`,
        )
      }
      await sleep(RETRY_SECONDS * 1000)
    }
  }
}

async function appliedCount(client: pg.Client): Promise<number> {
  const present = await client.query<{ present: boolean }>(`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present`)
  if (!present.rows[0].present) return 0
  const applied = await client.query<{ count: number }>('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')
  return applied.rows[0].count
}

/** Applies the migrations in `migrationsFolder` that the database lacks, in one transaction, and says where the schema stands. */
export async function applyMigrations({
  client,
  migrationsFolder,
  log = console.log,
}: {
  client: pg.Client
  migrationsFolder: string
  log?: Log
}): Promise<void> {
  const journal = JSON.parse(readFileSync(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] }
  const tags = journal.entries.map((entry) => entry.tag)
  const before = await appliedCount(client)
  const started = performance.now()
  await migrate(drizzle(client), { migrationsFolder })
  const after = await appliedCount(client)
  const elapsed = ((performance.now() - started) / 1000).toFixed(1)
  log(
    `Applied ${after - before} migration(s) in ${elapsed} s. The database holds ${after} of this release's ${tags.length}, up to ${tags.at(-1)}.`,
  )
}

async function main(): Promise<void> {
  const migrationsFolder = process.env.TIMELINE_MIGRATIONS_DIR ?? CHECKOUT_MIGRATIONS
  const client = await connectWithin(connectionFromEnvironment(process.env))
  try {
    await applyMigrations({ client, migrationsFolder })
  } finally {
    await client.end()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(`timeline migrate: ${error instanceof Error ? error.message : String(error)}`)
    // drizzle's error names the statement, and the Postgres error it wraps says why the statement failed.
    if (error instanceof Error && error.cause instanceof Error) {
      const code = (error.cause as { code?: string }).code
      console.error(`timeline migrate: Postgres said: ${error.cause.message}${code ? ` (SQLSTATE ${code})` : ''}`)
    }
    process.exit(1)
  })
}
