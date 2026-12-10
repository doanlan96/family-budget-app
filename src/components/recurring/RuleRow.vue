<script setup lang="ts">
import { computed } from 'vue'
import type { Category, IsoDate, RecurringRule } from '@/data/types'
import { formatDayLabel } from '@/domain/dates'
import { formatSignedVnd } from '@/domain/money'
import { describeFrequency } from '@/domain/recurrence'
import type { RuleIssue } from '@/stores/recurring'
import RuleCategoryChip from './RuleCategoryChip.vue'
import RuleSwitch from './RuleSwitch.vue'

const props = defineProps<{
  rule: RecurringRule
  /** Resolved from the ledger (deleted ones included); `null` when it cannot be found at all. */
  category: Category | null
  /** First occurrence after today, `null` when the rule is off or has ended. */
  nextDate: IsoDate | null
  todayDate: IsoDate
  issue?: RuleIssue
  isBusy?: boolean
}>()

const emit = defineEmits<{ toggle: [] }>()

const isCategoryGone = computed(() => props.category === null || props.category.deletedAt !== null)
const title = computed(
  () =>
    props.rule.note.trim() ||
    (isCategoryGone.value ? 'Danh mục đã xoá' : props.category?.name) ||
    'Khoản định kỳ',
)
const kindLabel = computed(() => (props.rule.kind === 'income' ? 'Thu' : 'Chi'))
const nextText = computed(() => {
  if (!props.rule.active) return 'Đang tắt'
  if (props.nextDate === null) return 'Đã kết thúc'
  return `Lần tới: ${formatDayLabel(props.nextDate, props.todayDate)}`
})
</script>

<template>
  <li class="rec-row" :class="{ 'is-off': !rule.active }">
    <RouterLink :to="`/recurring/${rule.id}`" class="rec-row__link">
      <RuleCategoryChip
        :icon="category?.icon ?? ''"
        :color="category?.color ?? 10"
        :name="category?.name ?? '?'"
      />
      <span class="rec-row__main">
        <span class="rec-row__title">{{ title }}</span>
        <span class="rec-row__sub">
          <span class="tag" :class="{ 'tag--accent': rule.kind === 'income' }">{{ kindLabel }}</span>
          {{ describeFrequency(rule) }}
        </span>
        <span class="rec-row__sub">{{ nextText }}</span>
        <span v-if="issue" class="rec-row__issue" role="status">{{ issue.message }}</span>
      </span>
      <span
        class="rec-row__amt money"
        :class="rule.kind === 'income' ? 'amt--income' : 'amt--expense'"
      >
        {{ formatSignedVnd(rule.kind, rule.amountVnd) }}
      </span>
    </RouterLink>
    <RuleSwitch
      :label="title"
      :is-on="rule.active"
      :is-disabled="isBusy"
      @toggle="emit('toggle')"
    />
  </li>
</template>
