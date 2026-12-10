<script setup lang="ts">
import { computed, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AccountNotice from '@/components/account/AccountNotice.vue'
import InviteCard from '@/components/account/InviteCard.vue'
import AuthorAvatar from '@/components/ledger/AuthorAvatar.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import ScreenLayout from '@/components/ScreenLayout.vue'
import { useAuthStore } from '@/stores/auth'

const MAX_MEMBERS = 2

const auth = useAuthStore()
const household = computed(() => (auth.status === 'ready' ? auth.household : null))
const isFull = computed(() => (household.value?.members.length ?? 0) >= MAX_MEMBERS)

// The other person may have joined since the last load.
watch(
  () => auth.status,
  (status) => {
    if (status === 'ready') auth.refreshHousehold().catch(() => undefined)
  },
  { immediate: true },
)
</script>

<template>
  <ScreenLayout title="Hộ gia đình" variant="push" back-to="/settings">
    <template v-if="household">
      <h2 class="section-title">Thành viên của {{ household.name }}</h2>
      <ul class="card rows">
        <li v-for="member in household.members" :key="member.userId" class="row-static">
          <AuthorAvatar :created-by="member.userId" size="lg" />
          <span class="row-static__main">
            <span class="row-static__title">
              {{ member.displayName }}{{ member.userId === auth.user?.id ? ' (bạn)' : '' }}
            </span>
            <span class="row-static__sub">
              {{ member.userId === household.createdBy ? 'Người tạo sổ' : 'Thành viên' }}
            </span>
          </span>
        </li>
      </ul>
      <p v-if="isFull" class="household-full">
        <AppIcon name="check" />
        Sổ đã đủ hai người. Không ai khác có thể tham gia.
      </p>
      <InviteCard v-else />
    </template>
    <AccountNotice v-else />
    <ToastHost />
  </ScreenLayout>
</template>
