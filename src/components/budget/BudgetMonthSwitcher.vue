<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'

defineProps<{ label: string; isBusy: boolean; isNextDisabled?: boolean }>()
const emit = defineEmits<{ shift: [delta: number] }>()
</script>

<template>
  <div class="budget-month" role="group" aria-label="Chọn tháng">
    <button type="button" class="icon-btn" aria-label="Tháng trước" :disabled="isBusy" @click="emit('shift', -1)">
      <AppIcon name="chevL" />
    </button>
    <p class="budget-month__label" aria-live="polite">{{ label }}</p>
    <button type="button" class="icon-btn" aria-label="Tháng sau" :disabled="isBusy || isNextDisabled" @click="emit('shift', 1)">
      <AppIcon name="chevR" />
    </button>
  </div>
</template>
