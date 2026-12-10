<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useBackClosable } from '@/composables/useBackClosable'
import type { Category, Uuid } from '@/data/types'
import { formatCompactVnd, MAX_AMOUNT_VND, parseAmountInput } from '@/domain/money'
import { BUDGET_MESSAGES, useBudgetStore } from '@/stores/budgets'
import BudgetCategoryChip from './BudgetCategoryChip.vue'
import { groupDigits } from './budgetCopy'

/** What the sheet edits: one category, or the household total (`categoryId: null`). */
export type BudgetTarget = {
  categoryId: Uuid | null
  category: Category | null
  /** The current limit, `null` when none is set yet. */
  limitVnd: number | null
}

const props = defineProps<{ target: BudgetTarget | null }>()
const emit = defineEmits<{ done: [message: string] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const budgets = useBudgetStore()
const inputId = useId()
const errorId = useId()
const input = ref<HTMLInputElement | null>(null)
const draft = ref('')
const problem = ref<string | null>(null)

const QUICK_ADDS = [100_000, 500_000, 1_000_000] as const

const title = computed(() =>
  props.target?.category ? `Hạn mức ${props.target.category.name}` : 'Hạn mức chung cả nhà',
)
const hasLimit = computed(() => props.target?.limitVnd != null)

watch(show, async (isOpen) => {
  if (!isOpen) return
  draft.value = props.target?.limitVnd ? groupDigits(String(props.target.limitVnd)) : ''
  problem.value = null
  budgets.clearError()
  await nextTick()
  input.value?.focus()
})

function onInput(event: Event): void {
  const field = event.target as HTMLInputElement
  const digits = field.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12)
  draft.value = groupDigits(digits)
  // Vue only re-renders when the bound string changed; keep the field in step with it.
  field.value = draft.value
  problem.value = null
}

function addQuick(amount: number): void {
  const next = Math.min((parseAmountInput(draft.value) ?? 0) + amount, MAX_AMOUNT_VND)
  draft.value = groupDigits(String(next))
  problem.value = null
}

async function save(): Promise<void> {
  if (!props.target) return
  const limit = parseAmountInput(draft.value)
  if (limit === null) {
    problem.value = BUDGET_MESSAGES.invalidLimit
    input.value?.focus()
    return
  }
  const result = await budgets.setLimit(props.target.categoryId, limit)
  if (!result.ok) {
    problem.value = result.message
    return
  }
  show.value = false
  emit('done', 'Đã lưu hạn mức')
}

async function remove(): Promise<void> {
  if (!props.target) return
  const result = await budgets.clearLimit(props.target.categoryId)
  if (!result.ok) {
    problem.value = result.message
    return
  }
  show.value = false
  emit('done', 'Đã xoá hạn mức')
}
</script>

<template>
  <van-popup v-model:show="show" position="bottom" round safe-area-inset-bottom :aria-label="title">
    <form class="budget-sheet" novalidate :aria-busy="budgets.isSaving" @submit.prevent="save">
      <span class="sheet__grab" aria-hidden="true" />
      <div class="budget-sheet__head">
        <BudgetCategoryChip v-if="target?.category" :category="target.category" />
        <span v-else class="budget-chip budget-chip--total" aria-hidden="true">
          <AppIcon name="target" />
        </span>
        <h2 class="sheet__title">{{ title }}</h2>
      </div>
      <p class="sheet__text">Tối đa mỗi tháng. Cảnh báo khi dùng từ 80%.</p>

      <label class="budget-field" :for="inputId">
        <span class="budget-field__label">Hạn mức mỗi tháng</span>
        <span class="budget-field__wrap" :class="{ 'has-error': problem }">
          <input
            :id="inputId"
            ref="input"
            class="budget-field__input money"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            placeholder="0"
            enterkeyhint="done"
            :value="draft"
            :aria-invalid="problem !== null"
            :aria-describedby="problem ? errorId : undefined"
            @input="onInput"
          />
          <span class="budget-field__suffix" aria-hidden="true">₫</span>
        </span>
      </label>
      <p v-if="problem" :id="errorId" class="budget-field__error" role="alert">{{ problem }}</p>

      <div class="budget-quick" role="group" aria-label="Cộng nhanh">
        <button
          v-for="amount in QUICK_ADDS"
          :key="amount"
          type="button"
          class="budget-quick__btn"
          :aria-label="`Cộng thêm ${formatCompactVnd(amount)}`"
          @click="addQuick(amount)"
        >
          +{{ formatCompactVnd(amount) }}
        </button>
      </div>

      <button type="submit" class="btn btn--primary btn--block" :disabled="budgets.isSaving">
        Lưu hạn mức
      </button>
      <button
        v-if="hasLimit"
        type="button"
        class="btn btn--plain-danger btn--block"
        :disabled="budgets.isSaving"
        @click="remove"
      >
        Xoá hạn mức
      </button>
    </form>
  </van-popup>
</template>
