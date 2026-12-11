<script setup lang="ts">
import { ref, useId } from 'vue'
import { groupDigits } from '@/components/budget/budgetCopy'

defineProps<{ label: string; error?: string | null }>()

/** The grouped digits as typed: `1.500.000`, or `0`. */
const model = defineModel<string>({ required: true })
const id = useId()
const errorId = useId()
const input = ref<HTMLInputElement | null>(null)

function onInput(event: Event): void {
  const field = event.target as HTMLInputElement
  const digits = field.value
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, 12)
  // `groupDigits` drops a lone zero, which is a real opening amount.
  model.value = digits === '0' ? digits : groupDigits(digits)
  // Vue only re-renders when the bound string changed; keep the field in step with it.
  field.value = model.value
}

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div class="field">
    <label class="field__label" :for="id">{{ label }}</label>
    <span class="savings-money">
      <input
        :id="id"
        ref="input"
        class="text-input savings-money__input money"
        :class="{ 'is-error': error }"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        placeholder="0"
        :value="model"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? errorId : undefined"
        @input="onInput"
      >
      <span class="savings-money__suffix" aria-hidden="true">₫</span>
    </span>
    <p v-if="error" :id="errorId" class="field__error" role="alert">{{ error }}</p>
  </div>
</template>
