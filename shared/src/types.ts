export type DatePrecision = 'exact' | 'year' | 'decade' | 'century' | 'approximate' | 'uncertain'

export type EventType = 'book' | 'person' | 'event' | 'movement' | 'idea' | 'artwork' | 'invention' | 'other'

export type RelationshipType = 'influenced_by' | 'caused' | 'contemporary_with' | 'preceded' | 'part_of' | 'related' | 'response_to'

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
  type: MediaType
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

export interface UpdateEventInput {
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
