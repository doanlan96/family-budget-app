<script setup lang="ts">
import type { BudgetStatus } from '@/domain/budget'
import { formatVnd } from '@/domain/money'
import BudgetCategoryChip from './BudgetCategoryChip.vue'
import BudgetProgress from './BudgetProgress.vue'
import BudgetStatusIcon from './BudgetStatusIcon.vue'
import { nameOf, statusLine } from './budgetCopy'

defineProps<{ status: BudgetStatus }>()
const emit = defineEmits<{ edit: [status: BudgetStatus] }>()
</script>

<template>
  <li class="budget-row" :data-state="status.state">
    <!-- The button is stretched over the whole row; the bar below stays readable by screen readers. -->
    <button
      type="button"
      class="budget-row__tap"
      :aria-label="`Sửa hạn mức ${nameOf(status)}`"
      @click="emit('edit', status)"
    >
      <BudgetCategoryChip v-if="status.category" :category="status.category" />
      <span class="budget-row__main">
        <span class="budget-row__title">{{ nameOf(status) }}</span>
        <span class="budget-row__sub money">
          {{ formatVnd(status.spentVnd) }} / {{ formatVnd(status.limitVnd) }}
        </span>
      </span>
      <span class="budget-pct money" :class="`budget-pct--${status.state}`">
        {{ status.percent }}%
      </span>
    </button>
    <div class="budget-row__meter">
      <BudgetProgress :status="status" />
      <p class="budget-msg" :class="`budget-msg--${status.state}`">
        <BudgetStatusIcon :state="status.state" />
        {{ statusLine(status) }}
      </p>
    </div>
  </li>
</template>
