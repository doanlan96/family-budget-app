<script setup lang="ts">
import { useBackClosable } from '@/composables/useBackClosable'

withDefaults(
  defineProps<{
    title: string
    message: string
    confirmLabel: string
    cancelLabel?: string
    /** Destructive action: the confirm button uses the danger colour. */
    isDanger?: boolean
    isBusy?: boolean
  }>(),
  { cancelLabel: 'Huỷ', isDanger: false, isBusy: false },
)

const emit = defineEmits<{ confirm: [] }>()

const show = defineModel<boolean>('show', { required: true })
// Android Back closes the sheet first, and only then leaves the screen.
useBackClosable(show)

function cancel(): void {
  show.value = false
}
</script>

<template>
  <van-popup
    v-model:show="show"
    position="bottom"
    round
    safe-area-inset-bottom
    role="alertdialog"
    :aria-label="title"
  >
    <div class="rec-confirm">
      <span class="sheet__grab" aria-hidden="true" />
      <h2 class="sheet__title">{{ title }}</h2>
      <p class="sheet__text rec-confirm__text">{{ message }}</p>
      <button
        type="button"
        class="btn btn--block rec-confirm__ok"
        :class="isDanger ? 'rec-btn--danger' : 'btn--primary'"
        :disabled="isBusy"
        @click="emit('confirm')"
      >
        {{ confirmLabel }}
      </button>
      <button type="button" class="btn btn--plain btn--block" @click="cancel">
        {{ cancelLabel }}
      </button>
    </div>
  </van-popup>
</template>
