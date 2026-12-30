import { asc, eq } from 'drizzle-orm'
import { db } from '../db/index.js'
import { events, relationships } from '../db/schema.js'
import { InvalidRelationshipTypeError, NotFoundError, SelfRelationshipError } from '../errors.js'
import type { Relationship, CreateRelationshipInput, RelationshipType } from 'shared'

const VALID_TYPES: RelationshipType[] = ['influenced_by', 'caused', 'contemporary_with', 'preceded', 'part_of', 'related', 'response_to']

const RELATIONSHIP_COLUMNS = {
  id: relationships.id,
  source_id: relationships.sourceId,
  target_id: relationships.targetId,
  type: relationships.type,
  notes: relationships.notes,
  created_at: relationships.createdAt,
}

function toRelationship(row: Omit<Relationship, 'created_at'> & { created_at: Date }): Relationship {
  return { ...row, created_at: row.created_at.toISOString() }
}

export async function getRelationshipsByEventId(eventId: string): Promise<{
  outgoing: Relationship[]
  incoming: Relationship[]
}> {
  const outgoing = await db
    .select(RELATIONSHIP_COLUMNS)
    .from(relationships)
    .where(eq(relationships.sourceId, eventId))
    .orderBy(asc(relationships.id))

  const incoming = await db
    .select(RELATIONSHIP_COLUMNS)
    .from(relationships)
    .where(eq(relationships.targetId, eventId))
    .orderBy(asc(relationships.id))

  return { outgoing: outgoing.map(toRelationship), incoming: incoming.map(toRelationship) }
}

async function eventExists(id: string): Promise<boolean> {
  const [event] = await db.select({ id: events.id }).from(events).where(eq(events.id, id))
  return event !== undefined
}

export async function createRelationship(input: CreateRelationshipInput): Promise<Relationship> {
  if (!VALID_TYPES.includes(input.type)) {
    throw new InvalidRelationshipTypeError(`Invalid relationship type: ${input.type}. Use one of: ${VALID_TYPES.join(', ')}`)
  }

  if (!(await eventExists(input.source_id))) {
    throw new NotFoundError(`Source event not found: ${input.source_id}`)
  }

  if (!(await eventExists(input.target_id))) {
    throw new NotFoundError(`Target event not found: ${input.target_id}`)
  }

  if (input.source_id === input.target_id) {
    throw new SelfRelationshipError('Cannot create relationship to self')
  }

  const [relationship] = await db
    .insert(relationships)
    .values({
      sourceId: input.source_id,
      targetId: input.target_id,
      type: input.type,
      notes: input.notes || null,
      createdAt: new Date(),
    })
    .returning(RELATIONSHIP_COLUMNS)

  return toRelationship(relationship)
}

export async function deleteRelationship(id: number): Promise<boolean> {
  const deleted = await db.delete(relationships).where(eq(relationships.id, id)).returning({ id: relationships.id })
  return deleted.length > 0
}

export async function getRelationshipById(id: number): Promise<Relationship | null> {
  const [relationship] = await db.select(RELATIONSHIP_COLUMNS).from(relationships).where(eq(relationships.id, id))
  return relationship ? toRelationship(relationship) : null
}
