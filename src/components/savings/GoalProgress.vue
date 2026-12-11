<script setup lang="ts">
import { computed } from 'vue'
import { toColorSlot } from '@/components/ledger/categoryIcons'
import type { SavingsGoalView } from '@/stores/savings'
import { progressPercent } from './savingsCopy'

const props = defineProps<{ goal: SavingsGoalView }>()

const percent = computed(() => progressPercent(props.goal.progress))
const color = computed(() => toColorSlot(props.goal.color))
</script>

<template>
  <span
    class="savings-bar"
    role="progressbar"
    :aria-label="`Tiến độ ${goal.name}`"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="percent"
  >
    <span class="savings-bar__fill" :class="`cat-chip--c${color}`" :style="{ '--p': `${percent}%` }" />
  </span>
</template>
