<script setup lang="ts">
import { useRouter } from 'vue-router'
import type { TimelineEvent } from 'shared/types'
import EventRelationships from '../components/EventRelationships.vue'
import EventTags from '../components/EventTags.vue'
import { useEvent } from '../composables/useEvent'
import { formatEventDate } from '../eventLabels'

const props = defineProps<{
  id: string
}>()

const router = useRouter()
const { event, loading, error } = useEvent(() => props.id)

function navigateToEvent(ev: TimelineEvent) {
  router.push(`/event/${ev.id}`)
}

function goBack() {
  router.push('/')
}
</script>

<template>
  <div class="event-page">
    <header class="page-header">
      <div class="header-content container">
        <button
          class="btn btn-ghost back-btn"
          @click="goBack">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="currentColor">
            <path
              fill-rule="evenodd"
              d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
              clip-rule="evenodd" />
          </svg>
          Back to Timeline
        </button>
      </div>
    </header>

    <main class="page-main container">
      <div
        v-if="loading"
        class="loading-state">
        <div class="spinner"></div>
        <p>Loading event...</p>
      </div>

      <div
        v-else-if="error"
        class="error-state">
        <p class="error-message">{{ error }}</p>
        <button
          class="btn btn-primary"
          @click="goBack">
          Return to Timeline
        </button>
      </div>

      <article
        v-else-if="event"
        class="event-article">
        <header class="event-header">
          <h1 class="event-title">{{ event.title }}</h1>

          <div class="event-meta">
            <span
              v-if="event.type"
              class="tag"
              :class="`tag-${event.type}`">
              {{ event.type }}
            </span>
            <span
              v-if="formatEventDate(event)"
              class="tag tag-other">
              {{ formatEventDate(event) }}
            </span>
          </div>

          <EventTags :tags="event.tags" />
        </header>

        <section
          v-if="event.summary"
          class="event-summary">
          <p>{{ event.summary }}</p>
        </section>

        <section
          v-if="event.details"
          class="event-details">
          <div
            class="rich-content"
            v-html="event.details"></div>
        </section>

        <EventRelationships
          :event="event"
          heading-tag="h2"
          @navigate="navigateToEvent" />
      </article>
    </main>
  </div>
</template>

<style scoped>
.event-page {
  min-height: 100vh;
  background-color: var(--color-bg);
}

.page-header {
  background-color: var(--color-bg-header);
  border-bottom: 1px solid var(--color-border);
  box-shadow: var(--shadow-sm);
}

.header-content {
  padding: 1rem 0;
}

.back-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.page-main {
  padding: 2rem 0;
  max-width: 800px;
}

.loading-state,
.error-state {
  text-align: center;
  padding: 4rem 0;
}

.loading-state p {
  margin-top: 1rem;
  color: var(--color-text-secondary);
}

.error-message {
  color: var(--color-error);
  margin-bottom: 1rem;
}

.event-article {
  --relationships-padding-top: 2rem;
  --relationships-title-size: 1.25rem;
  --relationships-title-gap: 1rem;
  --relationship-background: var(--color-bg-card);

  display: flex;
  flex-direction: column;
  gap: 2rem;
}

.event-header {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.event-title {
  font-size: 2rem;
  font-weight: 700;
  margin: 0;
  line-height: 1.2;
}

.event-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.event-summary {
  font-size: 1.125rem;
  color: var(--color-text-secondary);
  line-height: 1.6;
  border-left: 3px solid var(--color-primary);
  padding-left: 1rem;
}

.event-summary p {
  margin: 0;
}

.event-details {
  line-height: 1.7;
}

.rich-content {
  font-size: 1rem;
}

.rich-content :deep(p) {
  margin: 0 0 1rem;
}

.rich-content :deep(p:last-child) {
  margin-bottom: 0;
}

.rich-content :deep(h1),
.rich-content :deep(h2),
.rich-content :deep(h3) {
  margin: 1.5rem 0 0.75rem;
}

.rich-content :deep(ul),
.rich-content :deep(ol) {
  margin: 0 0 1rem;
  padding-left: 1.5rem;
}

.rich-content :deep(blockquote) {
  margin: 1rem 0;
  padding: 0.5rem 1rem;
  border-left: 3px solid var(--color-border);
  color: var(--color-text-secondary);
  font-style: italic;
}

.rich-content :deep(a) {
  color: var(--color-primary);
  text-decoration: underline;
}
</style>
