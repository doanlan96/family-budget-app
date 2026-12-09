<script setup lang="ts">
import { installCopy } from '@/composables/installCopy'
import type { InstallPlatform } from '@/composables/installPlatform'
import { useBackClosable } from '@/composables/useBackClosable'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  platform: InstallPlatform
  /** Chromium gave us beforeinstallprompt: one tap installs. */
  canPromptNatively: boolean
}>()

const emit = defineEmits<{ install: [] }>()

const show = defineModel<boolean>('show', { required: true })
useBackClosable(show)

const copy = installCopy(props.platform)

function close(): void {
  show.value = false
}
</script>

<template>
  <van-popup
    v-model:show="show"
    position="bottom"
    round
    safe-area-inset-bottom
    aria-label="Cài đặt ứng dụng"
  >
    <div class="install">
      <span class="sheet__grab" aria-hidden="true" />
      <h2 class="sheet__title">{{ copy.sheetTitle }}</h2>
      <p class="sheet__text">
        Mở nhanh từ Màn hình chính, chạy toàn màn hình và dùng được khi mất mạng.
      </p>
      <ol v-if="!canPromptNatively" class="steps">
        <li v-for="step in copy.steps" :key="step.title">
          <span class="steps__ic"><AppIcon :name="step.icon" /></span>
          <span class="steps__body">
            <strong>{{ step.title }}</strong>
            <span>{{ step.text }}</span>
          </span>
        </li>
      </ol>
      <div v-if="platform === 'ios'" class="install__arrow" aria-hidden="true">
        <AppIcon name="down" />
      </div>
      <button
        v-if="canPromptNatively"
        type="button"
        class="btn btn--primary btn--block"
        @click="emit('install')"
      >
        <AppIcon name="download" />
        Cài đặt ứng dụng
      </button>
      <button v-else type="button" class="btn btn--primary btn--block" @click="close">
        Đã hiểu
      </button>
      <button type="button" class="btn btn--plain btn--block" @click="close">Để sau</button>
    </div>
  </van-popup>
</template>
