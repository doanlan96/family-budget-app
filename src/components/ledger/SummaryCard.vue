<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import { balanceAmountTexts, signedAmountTexts } from './amountFit'
import FitAmount from './FitAmount.vue'
import { percentSpent } from './format'

const props = defineProps<{
  monthLabel: string
  incomeVnd: number
  expenseVnd: number
  balanceVnd: number
}>()

const percent = computed(() => percentSpent(props.incomeVnd, props.expenseVnd))
const balance = computed(() => balanceAmountTexts(props.balanceVnd))
const income = computed(() => signedAmountTexts('income', props.incomeVnd))
const expense = computed(() => signedAmountTexts('expense', props.expenseVnd))
const hint = computed(() =>
  percent.value === null ? 'Tháng này chưa có khoản thu nào' : `Đã chi ${percent.value}% thu nhập`,
)
const fill = computed(() => `${percent.value ?? 100}%`)
</script>

<template>
  <section class="card summary" :aria-label="`Tổng quan ${monthLabel.toLowerCase()}`">
    <p class="summary__label">Còn lại</p>
    <p class="summary__balance" :class="{ 'is-negative': balanceVnd < 0 }">
      <FitAmount :full="balance.full" :compact="balance.compact" />
    </p>
    <div class="split" role="img" :aria-label="hint">
      <span class="split__fill" :style="{ '--p': fill }" />
    </div>
    <p class="summary__hint">{{ hint }}</p>
    <div class="summary__cols">
      <div class="stat stat--income">
        <span class="stat__label"><AppIcon name="arrowDown" />Thu</span>
        <span class="stat__value"><FitAmount :full="income.full" :compact="income.compact" /></span>
      </div>
      <div class="stat stat--expense">
        <span class="stat__label"><AppIcon name="arrowUp" />Chi</span>
        <span class="stat__value"><FitAmount :full="expense.full" :compact="expense.compact" /></span>
      </div>
    </div>
  </section>
</template>
