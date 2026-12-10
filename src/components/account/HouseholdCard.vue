<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { useAuthStore } from '@/stores/auth'
import { remoteMessage } from './accountCopy'
import HouseholdAvatars from './HouseholdAvatars.vue'

/** The first card of Cài đặt: who shares the book, or how to start sharing it. */
const auth = useAuthStore()

interface Row {
  to: string | null
  title: string
  sub: string
}

const row = computed<Row>(() => {
  switch (auth.status) {
    case 'unconfigured':
      return { to: null, title: 'Đồng bộ chưa được thiết lập', sub: 'Sổ đang lưu trên máy này' }
    case 'signed-out':
      return { to: '/login', title: 'Đăng nhập để đồng bộ', sub: 'Dùng chung sổ với vợ/chồng' }
    case 'no-household':
      return { to: '/household/setup', title: 'Tạo hoặc tham gia sổ chung', sub: 'Chưa có sổ' }
    case 'stuck':
      return {
        to: '/settings/household',
        title: 'Chưa kết nối được sổ chung',
        sub: auth.error ? remoteMessage(auth.error.code) : '',
      }
    default:
      return { to: null, title: 'Đang tải sổ chung...', sub: '' }
  }
})
const household = computed(() => (auth.status === 'ready' ? auth.household : null))
const memberLine = computed(() =>
  (household.value?.members.length ?? 0) > 1 ? '2 thành viên' : 'Chờ vợ/chồng tham gia',
)
</script>

<template>
  <RouterLink v-if="household" to="/settings/household" class="card household-card">
    <HouseholdAvatars size="lg" />
    <span class="household-card__body">
      <span class="cell__title">{{ household.name }}</span>
      <span class="cell__sub">{{ memberLine }}</span>
    </span>
    <AppIcon name="chevR" class="cell__chev" />
  </RouterLink>
  <div v-else class="card cells">
    <RouterLink v-if="row.to" :to="row.to" class="cell">
      <span class="cell__icon"><AppIcon name="user" /></span>
      <span class="cell__body">
        <span class="cell__title">{{ row.title }}</span>
        <span class="cell__sub">{{ row.sub }}</span>
      </span>
      <AppIcon name="chevR" class="cell__chev" />
    </RouterLink>
    <div v-else class="cell">
      <span class="cell__icon"><AppIcon name="user" /></span>
      <span class="cell__body">
        <span class="cell__title">{{ row.title }}</span>
        <span class="cell__sub">{{ row.sub }}</span>
      </span>
    </div>
  </div>
</template>
