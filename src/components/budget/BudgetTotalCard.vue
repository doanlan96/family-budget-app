<script setup lang="ts">
import { computed } from 'vue'
import type { BudgetStatus } from '@/domain/budget'
import { formatVnd } from '@/domain/money'
import BudgetProgress from './BudgetProgress.vue'
import BudgetStatusIcon from './BudgetStatusIcon.vue'
import { statusLine } from './budgetCopy'

const props = defineProps<{
  /** `null` when no household limit is set. */
  total: BudgetStatus | null
  /** Everything spent this month, shown when there is no limit to compare with. */
  spentVnd: number
}>()
const emit = defineEmits<{ edit: [] }>()

const spent = computed(() => props.total?.spentVnd ?? props.spentVnd)
</script>

<template>
  <section class="card budget-total" aria-labelledby="budget-total-title">
    <h2 id="budget-total-title" class="budget-total__label">Cả nhà đã chi trong tháng</h2>
    <p class="budget-total__amount money">
      {{ formatVnd(spent) }}
      <span v-if="total" class="budget-total__of"> / {{ formatVnd(total.limitVnd) }}</span>
    </p>
    <template v-if="total">
      <BudgetProgress :status="total" />
      <p class="budget-msg" :class="`budget-msg--${total.state}`">
        <BudgetStatusIcon :state="total.state" />
        {{ statusLine(total) }}
        <span class="budget-msg__pct money">{{ total.percent }}%</span>
      </p>
    </template>
    <p v-else class="budget-total__hint">
      Chưa có hạn mức chung. Đặt một hạn mức cho cả nhà để biết còn được chi bao nhiêu.
    </p>
    <button type="button" class="btn btn--sm budget-total__edit" @click="emit('edit')">
      {{ total ? 'Sửa hạn mức chung' : 'Đặt hạn mức chung' }}
    </button>
  </section>
</template>
