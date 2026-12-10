<script setup lang="ts">
import { ref } from 'vue'
import { useInstallBanner } from '@/composables/useInstallBanner'
import { useInstallPrompt } from '@/composables/useInstallPrompt'
import AppIcon from './AppIcon.vue'
import InstallSheet from './InstallSheet.vue'

const install = useInstallPrompt()
const { isVisible, dismiss } = useInstallBanner(install)

const isSheetOpen = ref(false)

/** One tap where the browser allows it, otherwise the steps for this platform. */
async function onInstall(): Promise<void> {
  if (!install.canPromptNatively.value) {
    isSheetOpen.value = true
    return
  }
  // The browser's prompt works once: a "no" there is a "no" to this banner too.
  if (!(await install.promptInstall())) dismiss()
}

async function onSheetInstall(): Promise<void> {
  if (await install.promptInstall()) isSheetOpen.value = false
}
</script>

<template>
  <section v-if="isVisible" class="install-banner" aria-label="Cài đặt ứng dụng">
    <span class="install-banner__ic"><AppIcon name="phone" /></span>
    <span class="install-banner__body">
      <strong>Cài Sổ Nhà vào máy</strong>
      <span>Mở nhanh, dùng được khi mất mạng.</span>
    </span>
    <button type="button" class="btn btn--primary btn--sm" @click="onInstall">
      {{ install.canPromptNatively.value ? 'Cài đặt' : 'Xem cách' }}
    </button>
    <button type="button" class="icon-btn" aria-label="Đóng gợi ý cài đặt" @click="dismiss">
      <AppIcon name="close" />
    </button>
  </section>
  <InstallSheet
    v-model:show="isSheetOpen"
    :platform="install.platform"
    :can-prompt-natively="install.canPromptNatively.value"
    @install="onSheetInstall"
  />
</template>
