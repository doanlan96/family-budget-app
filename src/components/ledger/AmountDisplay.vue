<script setup lang="ts">
import { computed } from 'vue'
import type { Kind } from '@/data/types'
import { formatVnd } from '@/domain/money'

const props = defineProps<{ kind: Kind; digits: string }>()

const isEmpty = computed(() => props.digits === '')
const NBSP = ' '
/** `45.000`: the digits grouped, without the currency sign (it is drawn next to it). */
const numberText = computed(() =>
  isEmpty.value ? '0' : (formatVnd(Number(props.digits)).split(NBSP)[0] ?? '0'),
)
const sign = computed(() => (props.kind === 'income' ? '+' : '−'))
/** Longer numbers step down in size so 12 digits still fit a 360px screen. */
const sizeClass = computed(() => {
  const length = props.digits.length
  if (length > 11) return 'is-xxlong'
  if (length > 9) return 'is-xlong'
  if (length > 7) return 'is-long'
  return ''
})
const spoken = computed(() =>
  isEmpty.value
    ? 'Chưa nhập số tiền'
    : `${props.kind === 'income' ? 'Thu' : 'Chi'} ${formatVnd(Number(props.digits))}`,
)
</script>

<template>
  <div class="add-amount" :class="[sizeClass, { 'is-empty': isEmpty }]">
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ spoken }}</span>
    <span class="add-amount__sign" aria-hidden="true">{{ sign }}</span>
    <span class="add-amount__num money" aria-hidden="true">{{ numberText }}</span>
    <span class="add-amount__cur" aria-hidden="true">₫</span>
  </div>
</template>
