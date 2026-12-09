<script setup lang="ts" generic="T extends string">
import { useRadioKeys } from '@/composables/useRadioKeys'

export type SegmentOption<V extends string> = { value: V; label: string }

const props = defineProps<{
  options: readonly SegmentOption<T>[]
  label: string
}>()

const model = defineModel<T>({ required: true })

const onKeydown = useRadioKeys<T>({
  values: () => props.options.map((o) => o.value),
  current: () => model.value,
  select: (value) => {
    model.value = value
  },
})
</script>

<template>
  <div class="seg" role="radiogroup" :aria-label="label" @keydown="onKeydown">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="seg__btn"
      :class="{ 'is-on': option.value === model }"
      role="radio"
      :tabindex="option.value === model ? 0 : -1"
      :aria-checked="option.value === model"
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </div>
</template>
