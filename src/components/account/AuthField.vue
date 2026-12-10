<script setup lang="ts">
import { useId } from 'vue'

withDefaults(
  defineProps<{
    label: string
    type?: 'text' | 'email' | 'password'
    autocomplete?: string
    placeholder?: string
    /** Inline validation message. */
    error?: string | null
    /** Marks the input red without a message of its own (wrong password). */
    isInvalid?: boolean
  }>(),
  { type: 'text', autocomplete: 'off', placeholder: '', error: null, isInvalid: false },
)

const model = defineModel<string>({ required: true })
const inputId = useId()
const errorId = useId()
</script>

<template>
  <div class="field">
    <label class="field__label" :for="inputId">{{ label }}</label>
    <input
      :id="inputId"
      v-model="model"
      class="text-input"
      :class="{ 'is-error': error || isInvalid }"
      :type="type"
      :inputmode="type === 'email' ? 'email' : undefined"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      :aria-invalid="!!error || isInvalid"
      :aria-describedby="error ? errorId : undefined"
    />
    <p v-if="error" :id="errorId" class="field__error" role="alert">{{ error }}</p>
  </div>
</template>
