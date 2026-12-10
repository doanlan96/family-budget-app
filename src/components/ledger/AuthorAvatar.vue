<script setup lang="ts">
import { computed } from 'vue'
import type { Uuid } from '@/data/types'
import { authorInfo } from './author'

const props = withDefaults(defineProps<{ createdBy: Uuid | null; size?: 'sm' | 'md' | 'lg' }>(), {
  size: 'sm',
})
const info = computed(() => authorInfo(props.createdBy))
</script>

<template>
  <span class="author" :class="[`author--${size}`, `author--tone${info.tone}`]" aria-hidden="true">
    {{ info.initial }}
  </span>
</template>
