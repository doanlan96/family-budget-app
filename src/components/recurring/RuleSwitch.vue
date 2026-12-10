<script setup lang="ts">
defineProps<{
  /** Names the switch for screen readers, e.g. "Tiền nhà". */
  label: string
  isOn: boolean
  isDisabled?: boolean
}>()

const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    class="rec-switch"
    :class="{ 'is-on': isOn }"
    role="switch"
    :aria-checked="isOn"
    :aria-label="label"
    :disabled="isDisabled"
    @click="emit('toggle')"
  >
    <span class="rec-switch__track" aria-hidden="true"><span class="rec-switch__knob" /></span>
  </button>
</template>
