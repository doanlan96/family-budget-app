<script setup lang="ts">
import { computed } from 'vue'
import type { Category, Transaction } from '@/data/types'
import AuthorAvatar from './AuthorAvatar.vue'
import { signedAmountTexts } from './amountFit'
import { authorInfo } from './author'
import CategoryChip from './CategoryChip.vue'
import FitAmount from './FitAmount.vue'
import { categoryView } from './format'

const props = defineProps<{
  transaction: Transaction
  category: Category | null
  /** The month the list shows: lets the detail screen reload it after a reload of the page. */
  month: string
}>()

const view = computed(() => categoryView(props.category))
const isIncome = computed(() => props.transaction.kind === 'income')
const amount = computed(() =>
  signedAmountTexts(props.transaction.kind, props.transaction.amountVnd),
)
const author = computed(() => authorInfo(props.transaction.createdBy))
const title = computed(() => props.transaction.note.trim() || view.value.name)
const isRecurring = computed(() => props.transaction.recurringRuleId !== null)
const target = computed(() => ({
  name: 'transaction',
  params: { id: props.transaction.id },
  query: { m: props.month },
}))
</script>

<template>
  <li>
    <RouterLink class="tx-row" :to="target">
      <CategoryChip :icon="view.icon" :color="view.color" :is-income="isIncome" />
      <span class="tx-row__main">
        <span class="tx-row__title">{{ title }}</span>
        <span class="tx-row__sub">
          <AuthorAvatar :created-by="transaction.createdBy" />
          <span class="sr-only">{{ author.name }} nhập. </span>
          <span v-if="isIncome" class="tag tag--income">Thu</span>
          <span class="tx-row__cat">{{ view.name }}</span>
          <span v-if="view.isDeleted" class="tx-row__flag">(đã xoá)</span>
          <span v-if="isRecurring" class="tx-row__flag">· định kỳ</span>
        </span>
      </span>
      <span class="tx-row__amt" :class="isIncome ? 'amt--income' : 'amt--expense'">
        <FitAmount :full="amount.full" :compact="amount.compact" />
      </span>
    </RouterLink>
  </li>
</template>
