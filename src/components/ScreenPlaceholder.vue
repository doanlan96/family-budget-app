<script setup lang="ts">
import ScreenLayout from './ScreenLayout.vue'

defineProps<{
  title: string
  variant?: 'tab' | 'push' | 'modal'
  backTo?: string
}>()
</script>

<template>
  <ScreenLayout :title="title" :variant="variant" :back-to="backTo">
    <p class="placeholder">Sắp có</p>
  </ScreenLayout>
</template>
