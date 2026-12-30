import { and, eq, sql } from 'drizzle-orm'
import { db, type Executor } from '../db/index.js'
import { events, eventTags, tags } from '../db/schema.js'
import { NotFoundError } from '../errors.js'
import type { Tag } from 'shared'

const TAG_COLUMNS = { id: tags.id, name: tags.name }

// Names sort by byte, whatever the database's locale.
const BY_NAME = sql`${tags.name} COLLATE "C" ASC`

export async function getAllTags(): Promise<Tag[]> {
  return db.select(TAG_COLUMNS).from(tags).orderBy(BY_NAME)
}

export async function getTagsForEvent(eventId: string): Promise<Tag[]> {
  return db
    .select(TAG_COLUMNS)
    .from(tags)
    .innerJoin(eventTags, eq(tags.id, eventTags.tagId))
    .where(eq(eventTags.eventId, eventId))
    .orderBy(BY_NAME)
}

// The tag named `name`, made where none exists. A request that makes the same tag at the same moment
// takes the one that request made.
async function tagNamed(executor: Executor, name: string): Promise<Tag> {
  const [found] = await executor.select(TAG_COLUMNS).from(tags).where(eq(tags.name, name))
  if (found) return found
  const [made] = await executor.insert(tags).values({ name }).onConflictDoNothing({ target: tags.name }).returning(TAG_COLUMNS)
  if (made) return made
  const [raced] = await executor.select(TAG_COLUMNS).from(tags).where(eq(tags.name, name))
  return raced
}

// Links the event to each named tag, creates the tags that do not exist, and returns them all.
// Names are trimmed and lowercased first, so names that differ only in case or outer whitespace
// are one tag. A tag the event already carries keeps its one link.
export async function linkTagsToEvent(executor: Executor, eventId: string, tagNames: string[]): Promise<Tag[]> {
  const names = new Set(tagNames.map((name) => name.trim().toLowerCase()))
  const linked: Tag[] = []
  for (const name of names) {
    const tag = await tagNamed(executor, name)
    await executor.insert(eventTags).values({ eventId, tagId: tag.id }).onConflictDoNothing()
    linked.push(tag)
  }
  return linked
}

export async function addTagToEvent(eventId: string, tagName: string): Promise<Tag> {
  return db.transaction(async (tx) => {
    const [event] = await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId))
    if (!event) {
      throw new NotFoundError(`Event not found: ${eventId}`)
    }

    const [tag] = await linkTagsToEvent(tx, eventId, [tagName])
    return tag
  })
}

export async function removeTagFromEvent(eventId: string, tagId: number): Promise<boolean> {
  const removed = await db
    .delete(eventTags)
    .where(and(eq(eventTags.eventId, eventId), eq(eventTags.tagId, tagId)))
    .returning({ tagId: eventTags.tagId })
  return removed.length > 0
}
