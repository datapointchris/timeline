<script setup lang="ts">
import { computed } from 'vue'
import type { EventWithRelations, TimelineEvent } from 'shared/types'
import { formatRelationType } from '../eventLabels'

const props = defineProps<{
  event: EventWithRelations
  headingTag: 'h2' | 'h3'
}>()

const emit = defineEmits<{
  navigate: [event: TimelineEvent]
}>()

const sections = computed(() =>
  [
    { title: 'Relationships', inverse: false, relationships: props.event.relationships },
    { title: 'Referenced By', inverse: true, relationships: props.event.inverse_relationships },
  ].filter((section) => section.relationships.length > 0),
)
</script>

<template>
  <section
    v-for="section in sections"
    :key="section.title"
    class="relationships-section">
    <component
      :is="headingTag"
      class="section-title">
      {{ section.title }}
    </component>
    <div class="relationships-list">
      <button
        v-for="rel in section.relationships"
        :key="rel.id"
        class="relationship-item"
        @click="emit('navigate', rel.event)">
        <div class="relationship-main">
          <span class="relationship-type">{{ formatRelationType(rel.type, section.inverse) }}</span>
          <span class="relationship-target">{{ rel.event.title }}</span>
        </div>
        <span
          v-if="rel.notes"
          class="relationship-notes">
          {{ rel.notes }}
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
/* A view restyles these sections by setting the custom properties on an element around them. */
.relationships-section {
  border-top: 1px solid var(--color-border);
  padding-top: var(--relationships-padding-top, 1.5rem);
}

.section-title {
  font-size: var(--relationships-title-size, 1.125rem);
  font-weight: 600;
  margin: 0 0 var(--relationships-title-gap, 0.75rem);
}

.relationships-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.relationship-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.375rem;
  padding: 0.75rem;
  background-color: var(--relationship-background, var(--color-bg));
  border: var(--relationship-border, 1px solid var(--color-border));
  border-radius: var(--radius);
  cursor: pointer;
  transition: all 0.15s ease;
  text-align: left;
  width: 100%;
}

.relationship-item:hover {
  background-color: var(--color-border);
  border-color: var(--color-primary);
}

.relationship-main {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
}

.relationship-type {
  font-size: 0.875rem;
  color: var(--color-text-secondary);
  min-width: 7.5rem;
}

.relationship-target {
  font-weight: 500;
  color: var(--relationship-target-color, var(--color-primary));
}

.relationship-notes {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  font-style: italic;
  padding-left: 8.25rem;
}
</style>
