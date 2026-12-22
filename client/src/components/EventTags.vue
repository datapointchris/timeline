<script setup lang="ts">
import type { Tag } from 'shared/types'

defineProps<{
  tags: Tag[]
  clickable?: boolean
}>()

const emit = defineEmits<{
  select: [tag: string]
}>()
</script>

<template>
  <div
    v-if="tags.length > 0"
    class="tags-list">
    <template
      v-for="tag in tags"
      :key="tag.id">
      <button
        v-if="clickable"
        class="tag tag-clickable tag-purple"
        @click="emit('select', tag.name)">
        {{ tag.name }}
      </button>
      <span
        v-else
        class="tag tag-purple">
        {{ tag.name }}
      </span>
    </template>
  </div>
</template>

<style scoped>
.tags-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
