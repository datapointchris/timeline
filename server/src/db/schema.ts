import { pgTable, text, integer, boolean, timestamp, uniqueIndex, index, primaryKey } from 'drizzle-orm/pg-core'

// The cluster's load Job copies a SQLite dump of this app's rows into these tables by column name, so a rename
// here breaks that load. date_start and date_end are text: a historical date may be a year, a year and a month,
// or free text, and is_bce carries the era.

// When a row was written. Every writer sets it or takes the default, so none is NULL.
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' }).notNull().defaultNow()

export const events = pgTable(
  'events',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    summary: text('summary'),
    details: text('details'),
    dateStart: text('date_start'),
    dateEnd: text('date_end'),
    datePrecision: text('date_precision', {
      enum: ['exact', 'year', 'decade', 'century', 'approximate', 'uncertain'],
    }),
    dateDisplay: text('date_display'),
    isBce: boolean('is_bce').notNull().default(false),
    type: text('type', {
      enum: ['book', 'person', 'event', 'movement', 'idea', 'artwork', 'invention', 'other'],
    }),
    createdAt: instant('created_at'),
    updatedAt: instant('updated_at'),
  },
  (t) => [index('idx_events_date').on(t.dateStart, t.isBce), index('idx_events_type').on(t.type)],
)

export const tags = pgTable('tags', {
  id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
  name: text('name').notNull().unique(),
})

export const eventTags = pgTable(
  'event_tags',
  {
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.tagId] }),
    index('idx_event_tags_event').on(t.eventId),
    index('idx_event_tags_tag').on(t.tagId),
  ],
)

export const relationships = pgTable(
  'relationships',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    sourceId: text('source_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    targetId: text('target_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    type: text('type', {
      enum: ['influenced_by', 'caused', 'contemporary_with', 'preceded', 'part_of', 'related', 'response_to'],
    }).notNull(),
    notes: text('notes'),
    createdAt: instant('created_at'),
  },
  (t) => [
    uniqueIndex('relationships_source_target_type_unique').on(t.sourceId, t.targetId, t.type),
    index('idx_relationships_source').on(t.sourceId),
    index('idx_relationships_target').on(t.targetId),
    index('idx_relationships_type').on(t.type),
  ],
)

export const media = pgTable(
  'media',
  {
    id: integer('id').primaryKey().generatedByDefaultAsIdentity(),
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['image', 'link', 'video_url'] }),
    url: text('url').notNull(),
    caption: text('caption'),
    createdAt: instant('created_at'),
  },
  (t) => [index('idx_media_event').on(t.eventId)],
)

// Every table, each before any table it references, so deleting their rows in this order breaks no foreign key.
// The app role holds no TRUNCATE, so emptying the database goes through this list.
export const TABLES_CHILD_FIRST = [media, eventTags, relationships, tags, events] as const
