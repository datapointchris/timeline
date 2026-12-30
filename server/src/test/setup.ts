import { afterAll, beforeEach } from 'vitest'
import { closeDatabase, db } from '../db/index.js'
import { TABLES_CHILD_FIRST } from '../db/schema.js'

// The database is the one start-postgres.ts made and migrated for this run.
export async function resetDatabase(): Promise<void> {
  for (const table of TABLES_CHILD_FIRST) {
    await db.delete(table)
  }
}

beforeEach(async () => {
  await resetDatabase()
})

// Each test file loads its own copy of db/index.ts, and with it a pool of its own.
afterAll(async () => {
  await closeDatabase()
})
