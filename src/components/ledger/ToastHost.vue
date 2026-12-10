<script setup lang="ts">
import AppIcon from '../AppIcon.vue'
import { useToast } from './useToast'

withDefaults(defineProps<{ position?: 'bottom' | 'top' }>(), { position: 'bottom' })

const { toast, dismissToast } = useToast()

async function onAction(): Promise<void> {
  const action = toast.value?.action
  dismissToast()
  await action?.run()
}
</script>

<template>
  <div
    class="ledger-toast-host"
    :class="`ledger-toast-host--${position}`"
    :role="toast?.kind === 'error' ? 'alert' : 'status'"
    aria-live="polite"
  >
    <div v-if="toast" :key="toast.id" class="toast" :class="`toast--${toast.kind}`">
      <AppIcon :name="toast.kind === 'error' ? 'alert' : 'check'" />
      <span class="toast__msg">{{ toast.message }}</span>
      <button v-if="toast.action" type="button" class="toast__btn" @click="onAction">
        {{ toast.action.label }}
      </button>
    </div>
  </div>
</template>
