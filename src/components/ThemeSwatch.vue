<script setup lang="ts">
import { computed } from 'vue'
import type { AccentRoles } from '@/theme/color'
import type { PresetId, Scheme } from '@/theme/types'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  preset: PresetId
  name: string
  isSelected: boolean
  /** Only for the custom preset: its derived accent per scheme, applied as inline preview colours. */
  customRoles?: Record<Scheme, AccentRoles>
}>()

defineEmits<{ select: [] }>()

const SCHEMES: readonly Scheme[] = ['light', 'dark']

function halfStyle(scheme: Scheme): Record<string, string> | undefined {
  const roles = props.customRoles?.[scheme]
  if (!roles) return undefined
  return {
    '--accent': roles.accent,
    '--accent-soft': roles.accentSoft,
    '--on-accent': roles.onAccent,
  }
}

const halves = computed(() => SCHEMES.map((scheme) => ({ scheme, style: halfStyle(scheme) })))
</script>

<template>
  <button
    type="button"
    class="swatch"
    :class="{ 'is-on': isSelected }"
    role="radio"
    :tabindex="isSelected ? 0 : -1"
    :aria-checked="isSelected"
    @click="$emit('select')"
  >
    <span class="swatch__prev">
      <span
        v-for="half in halves"
        :key="half.scheme"
        class="swatch__half"
        :data-preset="preset"
        :data-scheme="half.scheme"
        :style="half.style"
      >
        <i class="sw-card" />
        <i class="sw-line" />
        <i class="sw-pill" />
      </span>
    </span>
    <span class="swatch__name">{{ name }}</span>
    <span v-if="isSelected" class="swatch__check"><AppIcon name="check" /></span>
  </button>
</template>
