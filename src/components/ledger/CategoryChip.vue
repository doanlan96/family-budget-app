<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import { toColorSlot, toIconName } from './categoryIcons'

const props = withDefaults(
  defineProps<{
    icon: string
    /** Colour slot 1..10 (--cat-N). */
    color: number
    size?: 'xs' | 'sm' | 'md' | 'xl'
    /** Small in-arrow badge: income rows are marked by shape as well as by colour. */
    isIncome?: boolean
    isGhost?: boolean
  }>(),
  { size: 'md', isIncome: false, isGhost: false },
)

const iconName = computed(() => toIconName(props.icon))
const slotClass = computed(() => `cat-chip--c${toColorSlot(props.color)}`)
</script>

<template>
  <span
    class="cat-chip"
    :class="[`cat-chip--${size}`, isGhost ? 'cat-chip--ghost' : slotClass]"
    aria-hidden="true"
  >
    <AppIcon :name="iconName" />
    <span v-if="isIncome" class="cat-chip__badge"><AppIcon name="arrowDown" /></span>
  </span>
</template>
