<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { ICONS, type IconName } from '@/components/icons'

const props = defineProps<{
  /** Icon key and colour slot 1..10 of the category (may be missing for a deleted one). */
  icon: string
  color: number
  /** Used as the fallback glyph (first letter) when the icon key is not in the icon set. */
  name: string
}>()

const slot = computed(() => Math.min(10, Math.max(1, Math.round(props.color) || 10)))
const known = computed(() => (props.icon in ICONS ? (props.icon as IconName) : null))
const letter = computed(() => props.name.trim().charAt(0).toUpperCase())
</script>

<template>
  <span class="rec-chip" :class="`rec-chip--${slot}`" aria-hidden="true">
    <AppIcon v-if="known" :name="known" />
    <span v-else class="rec-chip__letter">{{ letter }}</span>
  </span>
</template>
