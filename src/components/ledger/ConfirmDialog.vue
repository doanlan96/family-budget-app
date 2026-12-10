<script setup lang="ts">
import { nextTick, useId, watch } from 'vue'
import { useBackClosable } from '@/composables/useBackClosable'

withDefaults(
  defineProps<{
    title: string
    message: string
    confirmLabel: string
    cancelLabel?: string
    /** The confirm button is destructive (red), as for deletes and discards. */
    isDestructive?: boolean
    /** For dialogs that ask for something first (the default slot). */
    isConfirmDisabled?: boolean
  }>(),
  { cancelLabel: 'Huỷ', isDestructive: true, isConfirmDisabled: false },
)

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const titleId = useId()
const messageId = useId()
let isConfirmed = false

function onConfirm(): void {
  isConfirmed = true
  show.value = false
  emit('confirm')
}

function onCancel(): void {
  show.value = false
}

/** Any close that is not the confirm button (cancel, overlay tap, Escape, Android back) is a cancel. */
watch(show, (isOpen) => {
  if (isOpen) return
  if (isConfirmed) isConfirmed = false
  else emit('cancel')
})

function focusFirstButton(root: HTMLElement | null): void {
  nextTick().then(() => root?.querySelector<HTMLElement>('button')?.focus())
}

function onOpened(): void {
  focusFirstButton(document.querySelector<HTMLElement>(`[aria-labelledby="${titleId}"]`))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') onCancel()
}
</script>

<template>
  <van-popup
    v-model:show="show"
    round
    class="confirm-popup"
    role="alertdialog"
    aria-modal="true"
    :aria-labelledby="titleId"
    :aria-describedby="messageId"
    @opened="onOpened"
    @keydown="onKeydown"
  >
    <div class="confirm">
      <h2 :id="titleId" class="confirm__title">{{ title }}</h2>
      <p :id="messageId" class="confirm__msg">{{ message }}</p>
      <slot />
      <div class="confirm__actions">
        <button type="button" class="confirm__btn" @click="onCancel">{{ cancelLabel }}</button>
        <button
          type="button"
          class="confirm__btn"
          :class="isDestructive ? 'confirm__btn--danger' : 'confirm__btn--primary'"
          :disabled="isConfirmDisabled"
          @click="onConfirm"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </van-popup>
</template>
