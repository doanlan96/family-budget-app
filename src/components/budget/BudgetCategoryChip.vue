<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { ICONS, type IconName } from '@/components/icons'
import type { Category } from '@/data/types'

const props = defineProps<{ category: Category }>()

/** A category icon the icon set does not know (yet) falls back to the tag glyph. */
const iconName = computed<IconName>(() =>
  props.category.icon in ICONS ? (props.category.icon as IconName) : 'tag',
)
/** Colour slots are 1..10; anything else falls back to the neutral slot 10. */
const colorClass = computed(() => {
  const slot = Math.round(props.category.color)
  return `budget-chip--c${slot >= 1 && slot <= 10 ? slot : 10}`
})
</script>

<template>
  <span class="budget-chip" :class="colorClass" aria-hidden="true">
    <AppIcon :name="iconName" />
  </span>
</template>
