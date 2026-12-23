import type { EventSummary, InverseRelationshipType, RelationshipType } from 'shared/types'

/**
 * The date line shown for an event: its free-text date_display when set, otherwise its start
 * date, or its start and end when they differ, prefixed with BCE where it applies.
 */
export function formatEventDate(event: EventSummary): string {
  if (event.date_display) return event.date_display
  if (!event.date_start) return ''

  const prefix = event.is_bce ? 'BCE ' : ''
  if (event.date_end && event.date_end !== event.date_start) {
    return `${prefix}${event.date_start} – ${event.date_end}`
  }
  return `${prefix}${event.date_start}`
}

/**
 * The label for a relationship type: the type with spaces. An incoming relationship arrives from
 * the API with its inverse type, so both directions print the same way.
 */
export function formatRelationType(type: RelationshipType | InverseRelationshipType): string {
  return type.replace(/_/g, ' ')
}
