<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { remoteMessage } from './accountCopy'

/** What to show instead of a form when the account is not in the state the screen needs. */
const auth = useAuthStore()

const message = computed(() => {
  switch (auth.status) {
    case 'unconfigured':
      return 'Đồng bộ chưa được thiết lập cho bản này. Sổ vẫn dùng bình thường và lưu trên máy.'
    case 'signed-out':
      return 'Đăng nhập để dùng sổ chung. Chưa đăng nhập thì sổ vẫn lưu trên máy này.'
    case 'loading':
      return 'Đang tải sổ chung...'
    case 'stuck':
      return auth.error ? remoteMessage(auth.error.code) : ''
    case 'no-household':
      return 'Bạn đã đăng nhập nhưng chưa có sổ chung.'
    default:
      return 'Bạn đã đăng nhập và đang dùng sổ chung.'
  }
})
const link = computed(() => {
  switch (auth.status) {
    case 'unconfigured':
      return { to: '/', label: 'Về sổ của tôi' }
    case 'signed-out':
      return { to: '/login', label: 'Đăng nhập' }
    case 'no-household':
      return { to: '/household/setup', label: 'Tạo hoặc tham gia sổ chung' }
    case 'ready':
      return { to: '/', label: 'Về sổ chung' }
    default:
      return null
  }
})
const canRetry = computed(() => auth.status === 'stuck' && auth.error?.code !== 'account_mismatch')
</script>

<template>
  <div class="account-notice">
    <p class="card account-notice__text" role="status">{{ message }}</p>
    <RouterLink v-if="link" :to="link.to" class="btn btn--primary btn--block">
      {{ link.label }}
    </RouterLink>
    <button v-if="canRetry" type="button" class="btn btn--primary btn--block" @click="auth.retry()">
      Thử lại
    </button>
    <button
      v-if="auth.status === 'stuck'"
      type="button"
      class="btn btn--plain btn--block"
      @click="auth.signOut()"
    >
      Đăng xuất
    </button>
  </div>
</template>
