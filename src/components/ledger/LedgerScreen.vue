<script setup lang="ts">
import { useBackNavigation } from '@/composables/useBackNavigation'
import AppIcon from '../AppIcon.vue'

/**
 * A pushed screen with an optional pinned footer (the primary action in the thumb zone).
 * Same chrome as ScreenLayout's `push` variant; ScreenLayout has no footer slot.
 */
const props = withDefaults(
  defineProps<{
    title: string
    backTo?: string
    /** Overrides the default back behaviour (e.g. to ask before leaving). */
    onBack?: () => void
  }>(),
  { backTo: '/' },
)

const goBack = useBackNavigation(props.backTo)

function back(): void {
  if (props.onBack) props.onBack()
  else goBack()
}
</script>

<template>
  <main class="screen screen--push">
    <header class="appbar">
      <button type="button" class="icon-btn" aria-label="Quay lại" @click="back">
        <AppIcon name="chevL" />
      </button>
      <h1 class="appbar__title" tabindex="-1">{{ title }}</h1>
      <span class="appbar__side" />
    </header>
    <div class="scroll">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="action-bar">
      <slot name="footer" />
    </footer>
  </main>
</template>
