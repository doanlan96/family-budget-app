<script setup lang="ts">
import type { Category } from '@/data/types'
import BudgetCategoryChip from './BudgetCategoryChip.vue'

defineProps<{ category: Category }>()
const emit = defineEmits<{ set: [category: Category] }>()
</script>

<template>
  <li class="budget-row budget-row--unset">
    <button
      type="button"
      class="budget-row__tap"
      :aria-label="`Đặt hạn mức ${category.name}`"
      @click="emit('set', category)"
    >
      <BudgetCategoryChip :category="category" />
      <span class="budget-row__main">
        <span class="budget-row__title">{{ category.name }}</span>
        <span class="budget-row__sub">Chưa giới hạn</span>
      </span>
      <span class="budget-link" aria-hidden="true">Đặt</span>
    </button>
  </li>
</template>
