<script setup lang="ts">
import { usePwaUpdate } from '@/composables/usePwaUpdate'
import AppIcon from './AppIcon.vue'

const { needRefresh, updateServiceWorker } = usePwaUpdate()
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <button
      v-if="needRefresh"
      type="button"
      class="toast"
      @click="updateServiceWorker(true)"
    >
      <AppIcon name="sync" />
      <span class="toast__msg">Có bản mới, bấm để cập nhật</span>
    </button>
  </div>
</template>
