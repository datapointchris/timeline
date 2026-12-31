import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { db } from '../db/index.js'
import { events, eventTags, media, relationships, tags } from '../db/schema.js'
import { getTagsForEvent, linkTagsToEvent } from './tags.service.js'
import type {
  EventSummary,
  TimelineEvent,
  EventWithRelations,
  RelationshipType,
  RelationshipWithEvent,
  InverseRelationshipType,
  InverseRelationshipWithEvent,
  CreateEventInput,
  UpdateEventInput,
} from 'shared'

const INVERSES: Record<RelationshipType, InverseRelationshipType> = {
  influenced_by: 'influenced',
  caused: 'caused_by',
  contemporary_with: 'contemporary_with',
  preceded: 'followed',
  part_of: 'contains',
  related: 'related',
  response_to: 'prompted',
}

// date_start is free text, such as 1886, 1886-07-04, or 470 with is_bce. Its year is the integer it opens
// with: leading spaces are skipped, a sign is kept, and text that opens with no digit reads as 0. A text
// comparison would put 476 after 1886.
const SIGNED_YEAR = sql`(CASE WHEN ${events.dateStart} IS NULL THEN NULL ELSE coalesce(substring(${events.dateStart} FROM '^[[:space:]]*([+-]?[0-9]+)')::numeric, 0) * CASE WHEN ${events.isBce} THEN -1 ELSE 1 END END)`

// Ties within a year fall back to the text, which orders month and day, then to the order the events were
// written in. Text sorts by byte, whatever the database's locale.
const CHRONOLOGICAL = [
  sql`${SIGNED_YEAR} ASC NULLS FIRST`,
  sql`${events.dateStart} COLLATE "C" ASC NULLS FIRST`,
  asc(events.createdAt),
  sql`${events.id} COLLATE "C" ASC`,
]

// Every column but details, which only the single-event read returns, under the API's names.
const SUMMARY_COLUMNS = {
  id: events.id,
  title: events.title,
  summary: events.summary,
  date_start: events.dateStart,
  date_end: events.dateEnd,
  date_precision: events.datePrecision,
  date_display: events.dateDisplay,
  is_bce: events.isBce,
  type: events.type,
  created_at: events.createdAt,
  updated_at: events.updatedAt,
}

const EVENT_COLUMNS = { ...SUMMARY_COLUMNS, details: events.details }

const RELATED_EVENT_COLUMNS = {
  id: events.id,
  title: events.title,
  date_start: events.dateStart,
  date_end: events.dateEnd,
  is_bce: events.isBce,
  type: events.type,
}

type Instants<T> = Omit<T, 'created_at' | 'updated_at'> & { created_at: Date; updated_at: Date }

function toEventSummary(row: Instants<EventSummary>): EventSummary {
  return { ...row, created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString() }
}

function toTimelineEvent(row: Instants<TimelineEvent>): TimelineEvent {
  return { ...row, created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString() }
}

// The other event of a relationship, with only the fields a relationship list shows.
function relatedEvent(row: Pick<TimelineEvent, keyof typeof RELATED_EVENT_COLUMNS>): TimelineEvent {
  return { ...row, summary: null, details: null, date_precision: null, date_display: null, created_at: '', updated_at: '' }
}

export interface EventFilters {
  tag?: string
  type?: string
  after?: number
  before?: number
}

// The conditions that narrow an events query to the filters.
function filterConditions(filters: EventFilters | undefined): SQL[] {
  const conditions: SQL[] = []
  if (filters?.type) conditions.push(sql`${events.type} = ${filters.type}`)
  if (filters?.after !== undefined) conditions.push(sql`${SIGNED_YEAR} >= ${filters.after}`)
  if (filters?.before !== undefined) conditions.push(sql`${SIGNED_YEAR} <= ${filters.before}`)
  if (filters?.tag) {
    const tagged = db
      .select({ eventId: eventTags.eventId })
      .from(eventTags)
      .innerJoin(tags, eq(tags.id, eventTags.tagId))
      .where(eq(tags.name, filters.tag))
    conditions.push(inArray(events.id, tagged))
  }
  return conditions
}

export async function getAllEvents(filters?: EventFilters): Promise<EventSummary[]> {
  const rows = await db
    .select(SUMMARY_COLUMNS)
    .from(events)
    .where(and(...filterConditions(filters)))
    .orderBy(...CHRONOLOGICAL)
  return rows.map(toEventSummary)
}

export async function getEventById(id: string): Promise<EventWithRelations | null> {
  const [event] = await db.select(EVENT_COLUMNS).from(events).where(eq(events.id, id))
  if (!event) return null

  const eventTagList = await getTagsForEvent(id)

  const eventMedia = await db
    .select({
      id: media.id,
      event_id: media.eventId,
      type: media.type,
      url: media.url,
      caption: media.caption,
      created_at: media.createdAt,
    })
    .from(media)
    .where(eq(media.eventId, id))
    .orderBy(asc(media.id))

  const relationshipColumns = {
    id: relationships.id,
    source_id: relationships.sourceId,
    target_id: relationships.targetId,
    type: relationships.type,
    notes: relationships.notes,
    created_at: relationships.createdAt,
    event: RELATED_EVENT_COLUMNS,
  }

  const outgoing = await db
    .select(relationshipColumns)
    .from(relationships)
    .innerJoin(events, eq(relationships.targetId, events.id))
    .where(eq(relationships.sourceId, id))
    .orderBy(asc(relationships.id))

  const incoming = await db
    .select(relationshipColumns)
    .from(relationships)
    .innerJoin(events, eq(relationships.sourceId, events.id))
    .where(eq(relationships.targetId, id))
    .orderBy(asc(relationships.id))

  const outgoingWithEvents: RelationshipWithEvent[] = outgoing.map((r) => ({
    ...r,
    created_at: r.created_at.toISOString(),
    event: relatedEvent(r.event),
  }))

  const inverse_relationships: InverseRelationshipWithEvent[] = incoming.map((r) => ({
    ...r,
    type: INVERSES[r.type],
    created_at: r.created_at.toISOString(),
    event: relatedEvent(r.event),
  }))

  return {
    ...toTimelineEvent(event),
    tags: eventTagList,
    media: eventMedia.map((m) => ({ ...m, created_at: m.created_at.toISOString() })),
    relationships: outgoingWithEvents,
    inverse_relationships,
  }
}

export async function createEvent(input: CreateEventInput): Promise<TimelineEvent> {
  const now = new Date()

  // The event and its tag links commit together, so a failed link leaves no event behind.
  // A tag named twice links once, which leaves the events primary key as the only key
  // these inserts can repeat.
  return db.transaction(async (tx) => {
    const [event] = await tx
      .insert(events)
      .values({
        id: input.id,
        title: input.title,
        summary: input.summary || null,
        details: input.details || null,
        dateStart: input.date_start || null,
        dateEnd: input.date_end || null,
        datePrecision: input.date_precision || null,
        dateDisplay: input.date_display || null,
        isBce: Boolean(input.is_bce),
        type: input.type || null,
        createdAt: now,
        updatedAt: now,
      })
      .returning(EVENT_COLUMNS)

    await linkTagsToEvent(tx, input.id, input.tags ?? [])

    return toTimelineEvent(event)
  })
}

// Writes the change only where the event's updated_at still equals loadedAt, the one its writer read.
// The comparison is to the millisecond, the precision JSON carries, because a row written with the
// column's default holds microseconds. Where nothing matched, a second read tells a deleted event from
// one written since.
export async function updateEvent(id: string, input: UpdateEventInput, loadedAt: Date): Promise<TimelineEvent | 'not_found' | 'changed'> {
  const changes: Partial<typeof events.$inferInsert> = { updatedAt: new Date() }

  if (input.title !== undefined) changes.title = input.title
  if (input.summary !== undefined) changes.summary = input.summary
  if (input.details !== undefined) changes.details = input.details
  if (input.date_start !== undefined) changes.dateStart = input.date_start
  if (input.date_end !== undefined) changes.dateEnd = input.date_end
  if (input.date_precision !== undefined) changes.datePrecision = input.date_precision
  if (input.date_display !== undefined) changes.dateDisplay = input.date_display
  if (input.is_bce !== undefined) changes.isBce = Boolean(input.is_bce)
  if (input.type !== undefined) changes.type = input.type

  const [event] = await db
    .update(events)
    .set(changes)
    .where(and(eq(events.id, id), sql`date_trunc('milliseconds', ${events.updatedAt}) = ${loadedAt.toISOString()}::timestamptz`))
    .returning(EVENT_COLUMNS)
  if (event) return toTimelineEvent(event)

  const [held] = await db.select({ id: events.id }).from(events).where(eq(events.id, id))
  return held ? 'changed' : 'not_found'
}

export async function deleteEvent(id: string): Promise<boolean> {
  const deleted = await db.delete(events).where(eq(events.id, id)).returning({ id: events.id })
  return deleted.length > 0
}

// Case-insensitive. ESCAPE '' keeps a backslash in the query a plain character, where Postgres would read it
// as an escape.
function contains(column: AnyPgColumn, pattern: string): SQL {
  return sql`${column} ILIKE ${pattern} ESCAPE ''`
}

export async function searchEvents(query: string, filters?: EventFilters): Promise<EventSummary[]> {
  const pattern = `%${query}%`
  const rows = await db
    .select(SUMMARY_COLUMNS)
    .from(events)
    .where(
      and(
        sql`(${contains(events.title, pattern)} OR ${contains(events.summary, pattern)} OR ${contains(events.details, pattern)})`,
        ...filterConditions(filters),
      ),
    )
    .orderBy(...CHRONOLOGICAL)
  return rows.map(toEventSummary)
}
