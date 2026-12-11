<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue'
import { groupDigits } from '@/components/budget/budgetCopy'
import { describeError } from '@/components/ledger/errors'
import { useBackClosable } from '@/composables/useBackClosable'
import type { IsoDate } from '@/data/types'
import { isIsoDate } from '@/domain/dates'
import { type OpeningBalance, useSavingsStore } from '@/stores/savings'
import MoneyField from './MoneyField.vue'
import { parseOpeningInput } from './savingsCopy'

const props = defineProps<{ opening: OpeningBalance | null; today: IsoDate }>()
const emit = defineEmits<{ done: [message: string] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const savings = useSavingsStore()
const dateId = useId()
const dateErrorId = useId()
const amountField = ref<InstanceType<typeof MoneyField> | null>(null)
const amountText = ref('')
const date = ref<IsoDate>('')
const amountError = ref<string | null>(null)
const dateError = ref<string | null>(null)
const problem = ref<string | null>(null)
const isSaving = ref(false)

watch(show, async (isOpen) => {
  if (!isOpen) return
  const current = props.opening?.amountVnd
  amountText.value = current === undefined ? '' : current === 0 ? '0' : groupDigits(String(current))
  date.value = props.opening?.date ?? props.today
  amountError.value = null
  dateError.value = null
  problem.value = null
  await nextTick()
  amountField.value?.focus()
})
watch(amountText, () => {
  amountError.value = null
})
watch(date, () => {
  dateError.value = null
})

function dateProblem(): string | null {
  if (!isIsoDate(date.value)) return 'Chọn ngày.'
  return date.value > props.today ? 'Chọn hôm nay hoặc một ngày trước đó.' : null
}

async function save(): Promise<void> {
  if (isSaving.value) return
  const amount = parseOpeningInput(amountText.value)
  amountError.value = amount === null ? 'Nhập số tiền. Nếu không có đồng nào, nhập 0.' : null
  dateError.value = dateProblem()
  if (amount === null || dateError.value !== null) return
  isSaving.value = true
  problem.value = null
  try {
    await savings.setOpening(amount, date.value)
    show.value = false
    emit('done', 'Đã lưu số tiền ban đầu')
  } catch (cause) {
    problem.value = describeError(cause).message
    savings.clearError()
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <van-popup
    v-model:show="show"
    position="bottom"
    round
    safe-area-inset-bottom
    aria-label="Số tiền ban đầu"
  >
    <form class="savings-sheet" novalidate :aria-busy="isSaving" @submit.prevent="save">
      <span class="sheet__grab" aria-hidden="true" />
      <h2 class="sheet__title">Số tiền ban đầu</h2>
      <p class="sheet__text">
        Là số tiền cả nhà đang có vào đầu ngày bạn chọn, gồm tiền mặt và tiền trong ngân hàng. Từ
        ngày đó, Sổ Nhà cộng khoản thu và trừ khoản chi để ra số hiện có.
      </p>
      <MoneyField ref="amountField" v-model="amountText" label="Số tiền" :error="amountError" />
      <div class="field">
        <label class="field__label" :for="dateId">Có số tiền này vào ngày</label>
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
      <p v-if="problem" class="field__error" role="alert">{{ problem }}</p>
      <button type="submit" class="btn btn--primary btn--block" :disabled="isSaving">Lưu</button>
    </form>
  </van-popup>
</template>
