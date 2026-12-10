<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import { showToast } from '@/components/ledger/useToast'
import WipeDataRow from '@/components/settings/WipeDataRow.vue'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { useAccountAction } from './useAccountAction'

const auth = useAuthStore()
const sync = useSyncStore()
const { run } = useAccountAction()

const isSignOutOpen = ref(false)

const syncLine = computed(() => {
  if (sync.status === 'syncing') return 'Đang đồng bộ...'
  if (sync.pending > 0) return `${sync.pending} khoản chờ gửi`
  if (!sync.lastSyncedAt) return 'Chưa đồng bộ lần nào'
  const time = new Date(sync.lastSyncedAt).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return `Đồng bộ lần cuối lúc ${time}`
})

async function signOut(): Promise<void> {
  if (await run(() => auth.signOut())) showToast('Đã đăng xuất')
}
</script>

<template>
  <h2 class="section-title">Tài khoản</h2>
  <div class="card cells">
    <template v-if="auth.user">
      <div class="cell">
        <span class="cell__icon"><AppIcon name="user" /></span>
        <span class="cell__body">
          <span class="cell__title">Đang đăng nhập</span>
          <span class="cell__sub">{{ auth.user.email }}</span>
        </span>
      </div>
      <button v-if="auth.status === 'ready'" type="button" class="cell" @click="sync.syncNow()">
        <span class="cell__icon"><AppIcon name="sync" /></span>
        <span class="cell__body">
          <span class="cell__title">Đồng bộ ngay</span>
          <span class="cell__sub">{{ syncLine }}</span>
        </span>
      </button>
      <button type="button" class="cell" @click="isSignOutOpen = true">
        <span class="cell__icon"><AppIcon name="logout" /></span>
        <span class="cell__body"><span class="cell__title">Đăng xuất</span></span>
      </button>
    </template>
    <WipeDataRow />
  </div>
  <ConfirmDialog
    v-model:show="isSignOutOpen"
    title="Đăng xuất?"
    message="Sổ vẫn còn trên máy này và dùng tiếp được. Khoản chưa gửi sẽ được đồng bộ khi bạn đăng nhập lại."
    confirm-label="Đăng xuất"
    :is-destructive="false"
    @confirm="signOut"
  />
</template>
