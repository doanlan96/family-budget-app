<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { IconName } from '@/components/icons'
import { useSyncStore } from '@/stores/sync'
import { type SyncIndicator, useSyncIndicator } from './useSyncIndicator'

const ICON_BY_STATE: Record<SyncIndicator, IconName> = {
  synced: 'check',
  syncing: 'sync',
  offline: 'wifiOff',
  error: 'alert',
}

const sync = useSyncStore()
const { indicator } = useSyncIndicator()

const badge = computed(() => {
  const isWaiting = indicator.value === 'offline' || indicator.value === 'error'
  return isWaiting && sync.pending > 0 ? sync.pending : null
})
const label = computed(() => {
  const waiting = badge.value ? `, ${badge.value} khoản chờ gửi` : ''
  switch (indicator.value) {
    case 'syncing':
      return 'Đang đồng bộ'
    case 'offline':
      return `Offline${waiting}`
    case 'error':
      return `Đồng bộ lỗi${waiting}`
    default:
      return 'Đã đồng bộ'
  }
})
</script>

<template>
  <span
    v-if="indicator"
    class="sync-status"
    :class="`sync-status--${indicator}`"
    role="status"
    :title="label"
  >
    <AppIcon :name="ICON_BY_STATE[indicator]" :class="{ spin: indicator === 'syncing' }" />
    <span class="sr-only">{{ label }}</span>
    <span v-if="badge" class="sync-status__badge" aria-hidden="true">{{ badge }}</span>
  </span>
</template>
