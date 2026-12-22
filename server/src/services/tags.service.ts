import { db } from '../db/index.js'
import { NotFoundError } from '../errors.js'
import type { Tag } from 'shared'

export function getAllTags(): Tag[] {
  return db.prepare('SELECT * FROM tags ORDER BY name ASC').all() as Tag[]
}

export function getTagById(id: number): Tag | null {
  return db.prepare('SELECT * FROM tags WHERE id = ?').get(id) as Tag | null
}

export function deleteTag(id: number): boolean {
  const result = db.prepare('DELETE FROM tags WHERE id = ?').run(id)
  return result.changes > 0
}

export function getTagsForEvent(eventId: string): Tag[] {
  return db
    .prepare(
      `
    SELECT t.* FROM tags t
    JOIN event_tags et ON t.id = et.tag_id
    WHERE et.event_id = ?
    ORDER BY t.name ASC
  `,
    )
    .all(eventId) as Tag[]
}

// Links the event to each named tag, creates the tags that do not exist, and returns them all.
// Names are trimmed and lowercased first, so names that differ only in case or outer whitespace
// are one tag. A tag the event already carries keeps its one link.
export function linkTagsToEvent(eventId: string, tagNames: string[]): Tag[] {
  const findTag = db.prepare('SELECT * FROM tags WHERE name = ?')
  const insertTag = db.prepare('INSERT INTO tags (name) VALUES (?) RETURNING *')
  const linkTag = db.prepare('INSERT INTO event_tags (event_id, tag_id) VALUES (?, ?) ON CONFLICT DO NOTHING')

  const names = new Set(tagNames.map((name) => name.trim().toLowerCase()))
  return [...names].map((name) => {
    const tag = (findTag.get(name) ?? insertTag.get(name)) as Tag
    linkTag.run(eventId, tag.id)
    return tag
  })
}

export function addTagToEvent(eventId: string, tagName: string): Tag {
  const eventExists = db.prepare('SELECT 1 FROM events WHERE id = ?').get(eventId)
  if (!eventExists) {
    throw new NotFoundError(`Event not found: ${eventId}`)
  }

  const [tag] = linkTagsToEvent(eventId, [tagName])
  return tag
}

export function removeTagFromEvent(eventId: string, tagId: number): boolean {
  const result = db.prepare('DELETE FROM event_tags WHERE event_id = ? AND tag_id = ?').run(eventId, tagId)
  return result.changes > 0
}
