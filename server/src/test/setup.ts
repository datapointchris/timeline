import { afterAll, beforeEach } from 'vitest'
import { closeDatabase, db } from '../db/index.js'
import { events, eventTags, media, relationships, tags } from '../db/schema.js'

// The database is the one start-postgres.ts made and migrated for this run.
export async function resetDatabase(): Promise<void> {
  await db.delete(media)
  await db.delete(eventTags)
  await db.delete(relationships)
  await db.delete(tags)
  await db.delete(events)
}

beforeEach(async () => {
  await resetDatabase()
})

// Each test file loads its own copy of db/index.ts, and with it a pool of its own.
afterAll(async () => {
  await closeDatabase()
})
