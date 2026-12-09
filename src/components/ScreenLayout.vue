<script setup lang="ts">
import { useBackNavigation } from '@/composables/useBackNavigation'
import AppIcon from './AppIcon.vue'

const props = withDefaults(
  defineProps<{
    title: string
    /** tab: big title, root of a tab. push: app bar with back chevron. modal: app bar with close. */
    variant?: 'tab' | 'push' | 'modal'
    /** Where the back/close button goes when there is no history to go back to. */
    backTo?: string
  }>(),
  { variant: 'tab', backTo: '/' },
)

const goBack = useBackNavigation(props.backTo)
</script>

<template>
  <main class="screen" :class="`screen--${variant}`">
    <header v-if="variant !== 'tab'" class="appbar">
      <button
        type="button"
        class="icon-btn"
        :aria-label="variant === 'modal' ? 'Đóng' : 'Quay lại'"
        @click="goBack"
      >
        <AppIcon :name="variant === 'modal' ? 'close' : 'chevL'" />
      </button>
      <h1 class="appbar__title" tabindex="-1">{{ title }}</h1>
      <span class="appbar__side" />
    </header>
    <div class="scroll">
      <header v-if="variant === 'tab'" class="bigtitle">
        <h1 tabindex="-1">{{ title }}</h1>
      </header>
      <slot />
    </div>
  </main>
</template>
