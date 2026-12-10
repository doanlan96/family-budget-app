<script setup lang="ts">
import type { PickerOption } from 'vant'
import { computed, ref, watch } from 'vue'
import { useBackClosable } from '@/composables/useBackClosable'
import type { IsoDate } from '@/data/types'
import { parseIsoDate } from '@/domain/dates'

const props = defineProps<{ date: IsoDate; today: IsoDate }>()
const emit = defineEmits<{ pick: [date: IsoDate] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const MIN_YEAR = 2000
const MAX_YEARS_AHEAD = 5

const values = ref<string[]>([])
watch(
  show,
  (isOpen) => {
    if (!isOpen) return
    const parts = parseIsoDate(props.date) ?? parseIsoDate(props.today)
    if (parts) {
      values.value = [String(parts.year), pad(parts.month), pad(parts.day)]
    }
  },
  { immediate: true },
)

const minDate = new Date(MIN_YEAR, 0, 1)
const maxDate = computed(() => {
  const parts = parseIsoDate(props.today)
  return new Date((parts?.year ?? MIN_YEAR) + MAX_YEARS_AHEAD, 11, 31)
})

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Column labels in Vietnamese: `2026`, `Tháng 12`, `Ngày 9`. */
function formatter(type: string, option: PickerOption): PickerOption {
  const n = Number(option.value)
  if (type === 'month') return { ...option, text: `Tháng ${n}` }
  if (type === 'day') return { ...option, text: `Ngày ${n}` }
  return { ...option, text: String(option.value) }
}

function onConfirm(event: { selectedValues: (string | number)[] }): void {
  const [year, month, day] = event.selectedValues.map(Number)
  if (year === undefined || month === undefined || day === undefined) return
  emit('pick', `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`)
  show.value = false
}
</script>

<template>
  <van-popup v-model:show="show" position="bottom" round safe-area-inset-bottom aria-label="Chọn ngày">
    <van-date-picker
      v-model="values"
      title="Chọn ngày"
      confirm-button-text="Xong"
      cancel-button-text="Huỷ"
      :min-date="minDate"
      :max-date="maxDate"
      :formatter="formatter"
      @confirm="onConfirm"
      @cancel="show = false"
    />
  </van-popup>
</template>
