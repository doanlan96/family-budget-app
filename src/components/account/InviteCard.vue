<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { showToast } from '@/components/ledger/useToast'
import type { InviteInfo } from '@/data/remote/types'
import { useAuthStore } from '@/stores/auth'
import FormAlert from './FormAlert.vue'
import { inviteLink } from './invite'
import { useAccountAction } from './useAccountAction'

const auth = useAuthStore()
const { isBusy, problem, run } = useAccountAction()

const invite = shallowRef<InviteInfo | null>(null)
const link = computed(() => (invite.value ? inviteLink(invite.value.code, ownName()) : ''))
const expiry = computed(() => {
  if (!invite.value) return ''
  const date = new Date(invite.value.expiresAt)
  return `${date.getDate()} tháng ${date.getMonth() + 1}`
})
const canShare = typeof navigator.share === 'function'

function ownName(): string {
  const members = auth.household?.members ?? []
  return members.find((member) => member.userId === auth.user?.id)?.displayName ?? ''
}

function create(): Promise<boolean> {
  return run(async () => {
    invite.value = await auth.createInvite()
  })
}

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(link.value)
    showToast('Đã sao chép link mời')
  } catch {
    showToast('Chưa sao chép được. Giữ vào link để chép.', { kind: 'error' })
  }
}

async function share(): Promise<void> {
  try {
    await navigator.share({ title: 'Sổ Nhà', text: 'Vào sổ chung nhà mình', url: link.value })
  } catch {
    // Closing the share sheet rejects too: nothing to report.
  }
}
</script>

<template>
  <h2 class="section-title">Mời vợ/chồng</h2>
  <div class="card invite">
    <p class="invite__text">
      Gửi link này cho người ấy. Link dùng được một lần, hết hạn sau 7 ngày.
    </p>
    <FormAlert v-if="problem" :message="problem" />
    <template v-if="invite">
      <p class="invite__link">{{ link }}</p>
      <p class="invite__text">Hết hạn ngày {{ expiry }}. Tạo link mới sẽ thay link này.</p>
      <div class="invite__actions">
        <button type="button" class="btn btn--primary" @click="copy">
          <AppIcon name="copy" />
          Sao chép link
        </button>
        <button v-if="canShare" type="button" class="btn btn--soft" @click="share">
          <AppIcon name="share" />
          Chia sẻ
        </button>
      </div>
    </template>
    <button v-else type="button" class="btn btn--primary" :disabled="isBusy" @click="create">
      {{ isBusy ? 'Đang tạo...' : 'Tạo link mời' }}
    </button>
  </div>
</template>
