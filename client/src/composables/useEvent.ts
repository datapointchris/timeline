import { ref, watch, type Ref } from 'vue'
import type { EventWithRelations } from 'shared/types'
import { api } from '../api/client'

interface SingleEventState {
  event: Ref<EventWithRelations | null>
  loading: Ref<boolean>
  error: Ref<string | null>
}

/**
 * Reads one event with its tags and relationships into the refs it is given. A failed read
 * clears the event and leaves its message in error.
 */
export async function loadEvent(id: string, { event, loading, error }: SingleEventState) {
  loading.value = true
  error.value = null
  try {
    event.value = await api.events.get(id)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Failed to fetch event'
    event.value = null
  } finally {
    loading.value = false
  }
}

/**
 * The event whose id the getter returns, read again each time that id changes. Each caller gets
 * refs of its own, because the home page shows several events side by side.
 */
export function useEvent(id: () => string): SingleEventState {
  const state: SingleEventState = { event: ref(null), loading: ref(false), error: ref(null) }

  watch(
    id,
    (newId) => {
      if (newId) loadEvent(newId, state)
    },
    { immediate: true },
  )

  return state
}
