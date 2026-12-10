<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import InstallSheet from '@/components/InstallSheet.vue'
import { useInstallPrompt } from '@/composables/useInstallPrompt'
import { useOnboardingStore } from '@/stores/onboarding'

const install = useInstallPrompt()
const onboarding = useOnboardingStore()
const isOpen = ref(false)

// Opened after mounting so the sheet registers its history entry (Android back closes it).
onMounted(() => {
  if (install.isInstalled.value) onboarding.clearInstallHint()
  else isOpen.value = true
})
watch(isOpen, (open) => {
  // give the popup time to leave before it is unmounted
  if (!open) window.setTimeout(onboarding.clearInstallHint, 300)
})

async function onInstall(): Promise<void> {
  if (await install.promptInstall()) isOpen.value = false
}
</script>

<template>
  <InstallSheet
    v-model:show="isOpen"
    :platform="install.platform"
    :can-prompt-natively="install.canPromptNatively.value"
    @install="onInstall"
  />
</template>
