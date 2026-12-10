import { db } from '../db/index.js'
import type {
  EventSummary,
  TimelineEvent,
  Tag,
  Media,
  Relationship,
  EventWithRelations,
  RelationshipWithEvent,
  CreateEventInput,
  UpdateEventInput,
} from 'shared'

const INVERSES: Record<string, string> = {
  influenced_by: 'influenced',
  caused: 'caused_by',
  contemporary_with: 'contemporary_with',
  preceded: 'followed',
  part_of: 'contains',
  related: 'related',
  response_to: 'prompted',
}

// date_start is text, and a text comparison puts 476 after 1886. Ties within a year fall back to the
// text, which orders month and day.
const SIGNED_YEAR = 'CASE WHEN is_bce THEN -CAST(date_start AS INTEGER) ELSE CAST(date_start AS INTEGER) END'
const CHRONOLOGICAL = `ORDER BY ${SIGNED_YEAR} ASC, date_start ASC`

// Every column but details, which only the single-event read returns.
const SUMMARY_COLUMNS = 'id, title, summary, date_start, date_end, date_precision, date_display, is_bce, type, created_at, updated_at'

// SQLite has no boolean type, so is_bce comes back from a query as 0 or 1.
type EventRow = Omit<TimelineEvent, 'is_bce'> & { is_bce: number }
type SummaryRow = Omit<EventSummary, 'is_bce'> & { is_bce: number }

function toTimelineEvent(row: EventRow): TimelineEvent {
  return { ...row, is_bce: Boolean(row.is_bce) }
}

function toEventSummary(row: SummaryRow): EventSummary {
  return { ...row, is_bce: Boolean(row.is_bce) }
}

export interface EventFilters {
  tag?: string
  type?: string
  after?: number
  before?: number
}

// Returns the AND clauses that narrow an events query to the filters, and puts each value in params.
function filterClauses(filters: EventFilters | undefined, params: Record<string, string | number>): string {
  let query = ''

  if (filters?.type) {
    query += ' AND type = :type'
    params.type = filters.type
  }

  if (filters?.after !== undefined) {
    query += ` AND ${SIGNED_YEAR} >= :after`
    params.after = filters.after
  }

  if (filters?.before !== undefined) {
    query += ` AND ${SIGNED_YEAR} <= :before`
    params.before = filters.before
  }

  if (filters?.tag) {
    query += ' AND id IN (SELECT et.event_id FROM event_tags et JOIN tags t ON t.id = et.tag_id WHERE t.name = :tag)'
    params.tag = filters.tag
  }

  return query
}

export function getAllEvents(filters?: EventFilters): EventSummary[] {
  const params: Record<string, string | number> = {}
  const query = `SELECT ${SUMMARY_COLUMNS} FROM events WHERE 1=1${filterClauses(filters, params)} ${CHRONOLOGICAL}`

  const events = db.prepare(query).all(params) as SummaryRow[]

  return events.map(toEventSummary)
}

export function getEventById(id: string): EventWithRelations | null {
  const event = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow | undefined

  if (!event) return null

  const tags = db
    .prepare(
      `
    SELECT t.* FROM tags t
    JOIN event_tags et ON t.id = et.tag_id
    WHERE et.event_id = ?
  `,
    )
    .all(id) as Tag[]

  const media = db.prepare('SELECT * FROM media WHERE event_id = ?').all(id) as Media[]

  const outgoingRels = db
    .prepare(
      `
    SELECT r.*, e.id as event_id, e.title, e.date_start, e.date_end, e.is_bce, e.type as event_type
    FROM relationships r
    JOIN events e ON r.target_id = e.id
    WHERE r.source_id = ?
  `,
    )
    .all(id) as Array<
    Relationship & {
      event_id: string
      title: string
      date_start: string
      date_end: string
      is_bce: number
      event_type: string
    }
  >

  const incomingRels = db
    .prepare(
      `
    SELECT r.*, e.id as event_id, e.title, e.date_start, e.date_end, e.is_bce, e.type as event_type
    FROM relationships r
    JOIN events e ON r.source_id = e.id
    WHERE r.target_id = ?
  `,
    )
    .all(id) as Array<
    Relationship & {
      event_id: string
      title: string
      date_start: string
      date_end: string
      is_bce: number
      event_type: string
    }
  >

  const relationships: RelationshipWithEvent[] = outgoingRels.map((r) => ({
    id: r.id,
    source_id: r.source_id,
    target_id: r.target_id,
    type: r.type,
    notes: r.notes,
    created_at: r.created_at,
    event: toTimelineEvent({
      id: r.event_id,
      title: r.title,
      summary: null,
      details: null,
      date_start: r.date_start,
      date_end: r.date_end,
      date_precision: null,
      date_display: null,
      is_bce: r.is_bce,
      type: r.event_type as TimelineEvent['type'],
      created_at: '',
      updated_at: '',
    }),
  }))

  const inverse_relationships: RelationshipWithEvent[] = incomingRels.map((r) => ({
    id: r.id,
    source_id: r.source_id,
    target_id: r.target_id,
    type: INVERSES[r.type] as RelationshipWithEvent['type'],
    notes: r.notes,
    created_at: r.created_at,
    event: toTimelineEvent({
      id: r.event_id,
      title: r.title,
      summary: null,
      details: null,
      date_start: r.date_start,
      date_end: r.date_end,
      date_precision: null,
      date_display: null,
      is_bce: r.is_bce,
      type: r.event_type as TimelineEvent['type'],
      created_at: '',
      updated_at: '',
    }),
  }))

  return {
    ...toTimelineEvent(event),
    tags,
    media,
    relationships,
    inverse_relationships,
  }
}

export function createEvent(input: CreateEventInput): TimelineEvent {
  const now = new Date().toISOString()

  // The event and its tag links commit together, so a failed link leaves no event behind.
  // A tag named twice links once, which leaves the events primary key as the only key
  // these inserts can repeat.
  const insertEventWithTags = db.transaction(() => {
    const stmt = db.prepare(`
      INSERT INTO events (id, title, summary, details, date_start, date_end, date_precision, date_display, is_bce, type, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    stmt.run(
      input.id,
      input.title,
      input.summary || null,
      input.details || null,
      input.date_start || null,
      input.date_end || null,
      input.date_precision || null,
      input.date_display || null,
      input.is_bce ? 1 : 0,
      input.type || null,
      now,
      now,
    )

    for (const tagName of new Set(input.tags ?? [])) {
      const existingTag = db.prepare('SELECT id FROM tags WHERE name = ?').get(tagName) as { id: number } | undefined
      let tagId: number

      if (existingTag) {
        tagId = existingTag.id
      } else {
        const result = db.prepare('INSERT INTO tags (name) VALUES (?)').run(tagName)
        tagId = Number(result.lastInsertRowid)
      }

      db.prepare('INSERT INTO event_tags (event_id, tag_id) VALUES (?, ?)').run(input.id, tagId)
    }
  })

  insertEventWithTags()

  return toTimelineEvent(db.prepare('SELECT * FROM events WHERE id = ?').get(input.id) as EventRow)
}

export function updateEvent(id: string, input: UpdateEventInput): TimelineEvent | null {
  const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id)
  if (!existing) return null

  const now = new Date().toISOString()
  const fields: string[] = ['updated_at = ?']
  const values: (string | number | null)[] = [now]

  if (input.title !== undefined) {
    fields.push('title = ?')
    values.push(input.title)
  }
  if (input.summary !== undefined) {
    fields.push('summary = ?')
    values.push(input.summary)
  }
  if (input.details !== undefined) {
    fields.push('details = ?')
    values.push(input.details)
  }
  if (input.date_start !== undefined) {
    fields.push('date_start = ?')
    values.push(input.date_start)
  }
  if (input.date_end !== undefined) {
    fields.push('date_end = ?')
    values.push(input.date_end)
  }
  if (input.date_precision !== undefined) {
    fields.push('date_precision = ?')
    values.push(input.date_precision)
  }
  if (input.date_display !== undefined) {
    fields.push('date_display = ?')
    values.push(input.date_display)
  }
  if (input.is_bce !== undefined) {
    fields.push('is_bce = ?')
    values.push(input.is_bce ? 1 : 0)
  }
  if (input.type !== undefined) {
    fields.push('type = ?')
    values.push(input.type)
  }

  values.push(id)

  db.prepare(`UPDATE events SET ${fields.join(', ')} WHERE id = ?`).run(...values)

  return toTimelineEvent(db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow)
}

export function deleteEvent(id: string): boolean {
  const result = db.prepare('DELETE FROM events WHERE id = ?').run(id)
  return result.changes > 0
}

export function searchEvents(query: string, filters?: EventFilters): EventSummary[] {
  const params: Record<string, string | number> = { pattern: `%${query}%` }
  const results = db
    .prepare(
      `
    SELECT ${SUMMARY_COLUMNS} FROM events
    WHERE (title LIKE :pattern OR summary LIKE :pattern OR details LIKE :pattern)${filterClauses(filters, params)}
    ${CHRONOLOGICAL}
  `,
    )
    .all(params) as SummaryRow[]

  return results.map(toEventSummary)
}
