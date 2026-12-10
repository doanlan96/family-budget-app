<script setup lang="ts">
import { useRadioKeys } from '@/composables/useRadioKeys'
import AppIcon from '../AppIcon.vue'
import { COLOR_SLOTS, colorName } from './categoryIcons'

const model = defineModel<number>({ required: true })

const onKeydown = useRadioKeys<number>({
  values: () => COLOR_SLOTS,
  current: () => model.value,
  select: (slot) => {
    model.value = slot
  },
})

function tabIndexOf(slot: number): 0 | -1 {
  const anchor = (COLOR_SLOTS as readonly number[]).includes(model.value) ? model.value : 1
  return slot === anchor ? 0 : -1
}
</script>

<template>
  <div class="card pickgrid pickgrid--color" role="radiogroup" aria-label="Màu" @keydown="onKeydown">
    <button
      v-for="slot in COLOR_SLOTS"
      :key="slot"
      type="button"
      class="pick pick--color"
      :class="[`cat-chip--c${slot}`, { 'is-on': model === slot }]"
      role="radio"
      :aria-checked="model === slot"
      :aria-label="`${colorName(slot)}, màu ${slot} trên 10`"
      :tabindex="tabIndexOf(slot)"
      @click="model = slot"
    >
      <AppIcon v-if="model === slot" name="check" />
      <span v-else class="pick__num" aria-hidden="true">{{ slot }}</span>
    </button>
  </div>
</template>
