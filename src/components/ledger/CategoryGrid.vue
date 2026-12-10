<script setup lang="ts">
import { useRadioKeys } from '@/composables/useRadioKeys'
import type { Category, Uuid } from '@/data/types'
import AppIcon from '../AppIcon.vue'
import CategoryChip from './CategoryChip.vue'

const props = defineProps<{
  categories: readonly Category[]
  selectedId: Uuid | null
  /** Show the "Tất cả" button that opens the full list. */
  hasMore?: boolean
  label?: string
}>()

const emit = defineEmits<{ select: [id: Uuid]; more: [] }>()

const onKeydown = useRadioKeys<Uuid>({
  values: () => props.categories.map((c) => c.id),
  current: () => props.selectedId ?? props.categories[0]?.id ?? '',
  select: (id) => emit('select', id),
})

/** Roving tabindex: the checked radio, or the first one when nothing is checked yet. */
function tabIndexOf(id: Uuid, index: number): 0 | -1 {
  const anchor = props.categories.some((c) => c.id === props.selectedId)
    ? props.selectedId
    : props.categories[0]?.id
  return id === anchor && index >= 0 ? 0 : -1
}
</script>

<template>
  <div class="catgrid">
    <div
      class="catgrid__radios"
      role="radiogroup"
      :aria-label="label ?? 'Danh mục'"
      @keydown="onKeydown"
    >
      <button
        v-for="(category, index) in categories"
        :key="category.id"
        type="button"
        class="catcell"
        :class="{ 'is-on': category.id === selectedId }"
        role="radio"
        :aria-checked="category.id === selectedId"
        :tabindex="tabIndexOf(category.id, index)"
        @click="emit('select', category.id)"
      >
        <CategoryChip :icon="category.icon" :color="category.color" />
        <span class="catcell__name">{{ category.name }}</span>
        <span v-if="category.id === selectedId" class="catcell__check" aria-hidden="true">
          <AppIcon name="check" />
        </span>
      </button>
    </div>
    <button
      v-if="hasMore"
      type="button"
      class="catcell catcell--more"
      aria-haspopup="dialog"
      @click="emit('more')"
    >
      <CategoryChip icon="dots" :color="10" is-ghost />
      <span class="catcell__name">Tất cả</span>
    </button>
  </div>
</template>
