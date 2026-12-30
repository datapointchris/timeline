import pg from 'pg'
import { sql } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { logger } from '../lib/logger.js'
import { connectionFromEnvironment } from './connection.js'
import * as schema from './schema.js'

// The server logs in as the app role, which reads and writes rows and changes no schema. The migrate Job,
// server/src/db/apply-migrations.ts, makes the schema first as the database's owner. The pool connects on the
// first query, so a server whose database is not up yet starts, and /api/ready answers 503 until it is.
// Every wait on the database has a deadline, so a request fails rather than hangs:
// - a new connection gives up after 5 s;
// - Postgres cancels a statement after 10 s;
// - the driver gives up on an answer after 12 s, which covers a server that stopped answering on an open
//   connection, and the pool then drops that connection;
// - TCP keepalive finds a connection whose peer vanished without closing it.
const pool = new pg.Pool({
  ...connectionFromEnvironment(process.env),
  connectionTimeoutMillis: 5_000,
  statement_timeout: 10_000,
  query_timeout: 12_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
})

// Postgres ends an idle connection when it restarts or fails over, and the pool replaces it on the next query.
// An `error` event with no listener would end the process instead.
pool.on('error', (err) => {
  logger.warn({ err }, 'an idle database connection ended')
})

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema })

// What a service passes a query through: the pool, or one transaction's connection.
export type Executor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete' | 'execute'>

// Throws when the query fails, so a caller can tell a failing database from an unexpected answer.
export async function isDatabaseReady(): Promise<boolean> {
  const result = await db.execute<{ ok: number }>(sql`SELECT 1 AS ok`)
  return result.rows[0]?.ok === 1
}

export async function closeDatabase(): Promise<void> {
  await pool.end()
}
