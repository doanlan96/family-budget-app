<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useAuthStore } from '@/stores/auth'
import { remoteMessage } from './accountCopy'
import { useSyncIndicator } from './useSyncIndicator'

/** The words for the states the icon alone cannot explain. */
const auth = useAuthStore()
const { indicator, errorCode, retry } = useSyncIndicator()

const isSessionEnded = computed(() => auth.status === 'signed-out' && auth.error !== null)
const isOffline = computed(() => indicator.value === 'offline')
const canRetry = computed(() => errorCode.value !== 'account_mismatch')
</script>

<template>
  <div v-if="isOffline" class="sync-banner sync-banner--offline" role="status">
    <AppIcon name="wifiOff" />
    <span class="sync-banner__text">Đang offline, sẽ đồng bộ khi có mạng</span>
  </div>
  <div v-else-if="errorCode" class="sync-banner sync-banner--error" role="alert">
    <AppIcon name="alert" />
    <span class="sync-banner__text">Chưa đồng bộ được. {{ remoteMessage(errorCode) }}</span>
    <button v-if="canRetry" type="button" class="sync-banner__action" @click="retry">
      Thử lại
    </button>
    <RouterLink v-else to="/settings/household" class="sync-banner__action">Xem</RouterLink>
  </div>
  <div v-else-if="isSessionEnded" class="sync-banner sync-banner--error" role="alert">
    <AppIcon name="alert" />
    <span class="sync-banner__text">Phiên đăng nhập đã hết nên sổ chưa đồng bộ.</span>
    <RouterLink to="/login" class="sync-banner__action">Đăng nhập</RouterLink>
  </div>
</template>
