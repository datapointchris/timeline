// Each vocabulary is declared once as a list, in the order the client offers it, and its type is
// read from that list. The client imports the lists as values. The server imports only types from
// here, because its runtime image carries no copy of this package.
export const DATE_PRECISIONS = ['exact', 'year', 'decade', 'century', 'approximate', 'uncertain'] as const
export type DatePrecision = (typeof DATE_PRECISIONS)[number]

export const EVENT_TYPES = ['book', 'person', 'event', 'movement', 'idea', 'artwork', 'invention', 'other'] as const
export type EventType = (typeof EVENT_TYPES)[number]

export const RELATIONSHIP_TYPES = ['influenced_by', 'caused', 'contemporary_with', 'preceded', 'part_of', 'related', 'response_to'] as const
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number]

export type InverseRelationshipType = 'influenced' | 'caused_by' | 'contemporary_with' | 'followed' | 'contains' | 'related' | 'prompted'

export type MediaType = 'image' | 'link' | 'video_url'

// An event as the list and search endpoints return it. The rich-text details are left out, because
// only the single-event read displays them.
export interface EventSummary {
  id: string
  title: string
  summary: string | null
  date_start: string | null
  date_end: string | null
  date_precision: DatePrecision | null
  date_display: string | null
  is_bce: boolean
  type: EventType | null
  created_at: string
  updated_at: string
}

export interface TimelineEvent extends EventSummary {
  details: string | null
}

export interface Tag {
  id: number
  name: string
}

export interface EventTag {
  event_id: string
  tag_id: number
}

export interface Relationship {
  id: number
  source_id: string
  target_id: string
  type: RelationshipType
  notes: string | null
  created_at: string
}

export interface Media {
  id: number
  event_id: string
  type: MediaType | null
  url: string
  caption: string | null
  created_at: string
}

export interface EventWithRelations extends TimelineEvent {
  tags: Tag[]
  media: Media[]
  relationships: RelationshipWithEvent[]
  inverse_relationships: InverseRelationshipWithEvent[]
}

export interface RelationshipWithEvent extends Relationship {
  event: TimelineEvent
}

// A relationship read from its target. The server has already replaced the stored type with its
// inverse, so nothing that reads type inverts it again.
export interface InverseRelationshipWithEvent extends Omit<RelationshipWithEvent, 'type'> {
  type: InverseRelationshipType
}

export interface CreateEventInput {
  id: string
  title: string
  summary?: string
  details?: string
  date_start?: string
  date_end?: string
  date_precision?: DatePrecision
  date_display?: string
  is_bce?: boolean
  type?: EventType
  tags?: string[]
}

// A field left out stays as it is. updated_at is the event's updated_at as the writer read it. The
// server refuses the write with 409 `event_changed` where the event was written after that read, so
// a page left open cannot overwrite a newer edit with its older copy.
export interface UpdateEventInput {
  updated_at: string
  title?: string
  summary?: string
  details?: string
  date_start?: string
  date_end?: string
  date_precision?: DatePrecision
  date_display?: string
  is_bce?: boolean
  type?: EventType
}

export interface CreateRelationshipInput {
  source_id: string
  target_id: string
  type: RelationshipType
  notes?: string
}

export interface CreateMediaInput {
  event_id: string
  type: MediaType
  url: string
  caption?: string
}
