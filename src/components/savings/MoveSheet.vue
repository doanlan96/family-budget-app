<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { groupDigits } from '@/components/budget/budgetCopy'
import { describeError } from '@/components/ledger/errors'
import { useBackClosable } from '@/composables/useBackClosable'
import type { IsoDate } from '@/data/types'
import { MAX_NOTE_LENGTH } from '@/data/validation'
import { isIsoDate } from '@/domain/dates'
import { formatVnd, parseAmountInput } from '@/domain/money'
import { type SavingsGoalView, useSavingsStore } from '@/stores/savings'
import MoneyField from './MoneyField.vue'

const props = defineProps<{
  goal: SavingsGoalView
  direction: 'deposit' | 'withdraw'
  today: IsoDate
}>()
const emit = defineEmits<{ done: [message: string] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const savings = useSavingsStore()
const dateId = useId()
const dateErrorId = useId()
const noteId = useId()
const amountField = ref<InstanceType<typeof MoneyField> | null>(null)
const amountText = ref('')
const date = ref<IsoDate>('')
const note = ref('')
const amountError = ref<string | null>(null)
const dateError = ref<string | null>(null)
const problem = ref<string | null>(null)
const isSaving = ref(false)

const isDeposit = computed(() => props.direction === 'deposit')
const title = computed(() => `${isDeposit.value ? 'Gửi vào' : 'Rút từ'} ${props.goal.name}`)
const amount = computed(() => parseAmountInput(amountText.value))
/** Allowed (the money may come in later), but worth saying before it is saved. */
const isOverUnallocated = computed(
  () => isDeposit.value && amount.value !== null && amount.value > savings.unallocated,
)

watch(show, async (isOpen) => {
  if (!isOpen) return
  amountText.value = ''
  note.value = ''
  date.value = props.today
  amountError.value = null
  dateError.value = null
  problem.value = null
  await nextTick()
  amountField.value?.focus()
})
watch(amountText, () => {
  amountError.value = null
  problem.value = null
})
watch(date, () => {
  dateError.value = null
})

function takeAll(): void {
  amountText.value = groupDigits(String(props.goal.balanceVnd))
}

function dateProblem(): string | null {
  if (!isIsoDate(date.value)) return 'Chọn ngày.'
  return date.value > props.today ? 'Chọn hôm nay hoặc một ngày trước đó.' : null
}

async function save(): Promise<void> {
  if (isSaving.value) return
  const value = amount.value
  amountError.value = value === null ? 'Nhập số tiền lớn hơn 0.' : null
  dateError.value = dateProblem()
  if (value === null || dateError.value !== null) return
  isSaving.value = true
  problem.value = null
  try {
    const signed = isDeposit.value ? value : -value
    await savings.move(props.goal.id, signed, date.value, note.value.trim())
    show.value = false
    emit('done', isDeposit.value ? 'Đã gửi vào mục tiêu' : 'Đã rút khỏi mục tiêu')
  } catch (cause) {
    problem.value = describeError(cause).message
    savings.clearError()
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <van-popup v-model:show="show" position="bottom" round safe-area-inset-bottom :aria-label="title">
    <form class="savings-sheet" novalidate :aria-busy="isSaving" @submit.prevent="save">
      <span class="sheet__grab" aria-hidden="true" />
      <h2 class="sheet__title">{{ title }}</h2>
      <p v-if="isDeposit" class="sheet__text">
        Chỉ đánh dấu tiền cho mục tiêu này, không tính là chi tiêu. Chưa phân bổ:
        <span class="money">{{ formatVnd(savings.unallocated) }}</span>.
      </p>
      <p v-else class="sheet__text">
        Tiền trở về phần chưa phân bổ, không tính là thu nhập. Mục tiêu đang có
        <span class="money">{{ formatVnd(goal.balanceVnd) }}</span>.
      </p>

      <MoneyField ref="amountField" v-model="amountText" label="Số tiền" :error="amountError" />
      <button
        v-if="!isDeposit && goal.balanceVnd > 0"
        type="button"
        class="savings-sheet__chip"
        @click="takeAll"
      >
        Rút hết
      </button>
      <p v-if="isOverUnallocated" class="savings-sheet__hint" role="status">
        Nhiều hơn số chưa phân bổ, phần chưa phân bổ sẽ bị âm.
      </p>

      <div class="field">
        <label class="field__label" :for="dateId">Ngày</label>
        <input
          :id="dateId"
          v-model="date"
          class="text-input"
          :class="{ 'is-error': dateError }"
          type="date"
          :max="today"
          :aria-invalid="dateError ? 'true' : undefined"
          :aria-describedby="dateError ? dateErrorId : undefined"
        >
        <p v-if="dateError" :id="dateErrorId" class="field__error" role="alert">{{ dateError }}</p>
      </div>
      <div class="field">
        <label class="field__label" :for="noteId">Ghi chú (không bắt buộc)</label>
        <input
          :id="noteId"
          v-model="note"
          class="text-input"
          type="text"
          autocomplete="off"
          enterkeyhint="done"
          :maxlength="MAX_NOTE_LENGTH"
        >
      </div>

      <p v-if="problem" class="field__error" role="alert">{{ problem }}</p>
      <button type="submit" class="btn btn--primary btn--block" :disabled="isSaving">
        {{ isDeposit ? 'Gửi vào' : 'Rút ra' }}
      </button>
    </form>
  </van-popup>
</template>
