<script setup lang="ts">
import { useBackClosable } from '@/composables/useBackClosable'
import type { Category, Uuid } from '@/data/types'
import CategoryGrid from './CategoryGrid.vue'

defineProps<{ categories: readonly Category[]; selectedId: Uuid | null }>()
const emit = defineEmits<{ select: [id: Uuid] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

function pick(id: Uuid): void {
  emit('select', id)
  show.value = false
}
</script>

<template>
  <van-popup
    v-model:show="show"
    position="bottom"
    round
    safe-area-inset-bottom
    aria-label="Tất cả danh mục"
  >
    <div class="cat-sheet">
      <span class="sheet__grab" aria-hidden="true" />
      <h2 class="sheet__title">Tất cả danh mục</h2>
      <CategoryGrid
        class="cat-sheet__grid"
        :categories="categories"
        :selected-id="selectedId"
        label="Tất cả danh mục"
        @select="pick"
      />
    </div>
  </van-popup>
</template>
