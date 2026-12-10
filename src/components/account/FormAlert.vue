<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'

defineProps<{ message: string }>()
</script>

<template>
  <p class="ledger-alert" role="alert">
    <AppIcon name="alert" />
    <span class="ledger-alert__text">{{ message }}</span>
  </p>
</template>
