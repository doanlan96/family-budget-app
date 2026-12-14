<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import CategoryChip from '@/components/ledger/CategoryChip.vue'
import { formatVnd } from '@/domain/money'
import type { SavingsGoalView } from '@/stores/savings'
import GoalProgress from './GoalProgress.vue'
import { progressPercent, remainingText } from './savingsCopy'

const props = defineProps<{ goal: SavingsGoalView }>()

const percent = computed(() => progressPercent(props.goal.progress))
</script>

<template>
  <li>
    <RouterLink :to="{ name: 'savings-goal', params: { id: goal.id } }" class="goal-row">
      <span class="goal-row__head">
        <CategoryChip :icon="goal.icon" :color="goal.color" />
        <span class="goal-row__main">
          <span class="goal-row__name">{{ goal.name }}</span>
          <span class="goal-row__sub" :class="{ 'is-negative': goal.balanceVnd < 0 }">
            <span class="money">{{ formatVnd(goal.balanceVnd) }}</span> /
            <span class="money">{{ formatVnd(goal.targetVnd) }}</span>
          </span>
        </span>
        <AppIcon name="chevR" class="cell__chev" />
      </span>
      <GoalProgress :goal="goal" />
      <span class="goal-row__foot">
        <span>{{ remainingText(goal.balanceVnd, goal.targetVnd) }}</span>
        <span class="goal-row__pct">{{ percent }}%</span>
      </span>
    </RouterLink>
  </li>
</template>
