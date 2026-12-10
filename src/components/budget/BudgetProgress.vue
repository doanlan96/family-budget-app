<script setup lang="ts">
import { computed } from 'vue'
import type { BudgetStatus } from '@/domain/budget'
import { progressText } from './budgetCopy'

const props = defineProps<{ status: BudgetStatus }>()

/** The bar stops at 100% (an overspent budget is a full red bar); the words say how far over. */
const fillPercent = computed(() => Math.min(props.status.percent, 100))
const fillStyle = computed(() => ({ '--p': `${Math.min(props.status.ratio, 1) * 100}%` }))
</script>

<template>
  <div
    class="budget-bar"
    :class="`budget-bar--${status.state}`"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="fillPercent"
    :aria-valuetext="progressText(status)"
    :style="fillStyle"
  >
    <span class="budget-bar__fill" />
  </div>
</template>
