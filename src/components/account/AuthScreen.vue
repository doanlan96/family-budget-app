<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import { useBackNavigation } from '@/composables/useBackNavigation'

/** The frame of the sign-in, sign-up, invite and first-household screens. */
const props = withDefaults(defineProps<{ title: string; sub?: string; backTo?: string }>(), {
  sub: '',
  backTo: '/settings',
})

const goBack = useBackNavigation(props.backTo)
</script>

<template>
  <main class="screen screen--push">
    <header class="appbar">
      <button type="button" class="icon-btn" aria-label="Quay lại" @click="goBack">
        <AppIcon name="chevL" />
      </button>
    </header>
    <div class="scroll">
      <div class="auth">
        <span class="auth__logo" aria-hidden="true"><AppIcon name="wallet" /></span>
        <h1 class="auth__title" tabindex="-1">{{ title }}</h1>
        <p v-if="sub" class="auth__sub">{{ sub }}</p>
        <slot />
      </div>
    </div>
  </main>
</template>
