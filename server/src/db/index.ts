import Database, { type Database as DatabaseType } from 'better-sqlite3'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true'

const retiredPath = process.env.DATABASE_PATH
if (retiredPath && retiredPath !== process.env.TIMELINE_DATABASE_PATH) {
  throw new Error('DATABASE_PATH is retired: set TIMELINE_DATABASE_PATH instead')
}

// src/test/setup.ts deletes every row before each test, so a suite pointed at TIMELINE_DATABASE_PATH would
// wipe that database. Tests always open :memory:.
const DB_PATH = isTest ? ':memory:' : (process.env.TIMELINE_DATABASE_PATH ?? path.join(__dirname, '..', '..', '..', 'data', 'timeline.db'))

const MIGRATIONS_DIR = process.env.TIMELINE_MIGRATIONS_DIR ?? path.join(__dirname, '..', '..', 'migrations')

// better-sqlite3 creates a missing database file but refuses a missing directory.
if (DB_PATH !== ':memory:') {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
}

export const db: DatabaseType = new Database(DB_PATH)

if (!isTest) {
  db.pragma('journal_mode = WAL')
}
db.pragma('foreign_keys = ON')

export function initializeDatabase(): void {
  const drizzleDb = drizzle(db)
  migrate(drizzleDb, { migrationsFolder: MIGRATIONS_DIR })
}

// Throws when the query fails, so a caller can tell a failing database from an unexpected answer.
export function isDatabaseReady(): boolean {
  const row = db.prepare('SELECT 1 as ok').get() as { ok: number } | undefined
  return row?.ok === 1
}

export function closeDatabase(): void {
  db.close()
}
