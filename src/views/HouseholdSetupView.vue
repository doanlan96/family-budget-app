<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AccountNotice from '@/components/account/AccountNotice.vue'
import AuthField from '@/components/account/AuthField.vue'
import AuthScreen from '@/components/account/AuthScreen.vue'
import { remoteMessage } from '@/components/account/accountCopy'
import FormAlert from '@/components/account/FormAlert.vue'
import {
  clearPendingInvite,
  parseInviteCode,
  readPendingInvite,
  SPENT_INVITE_TITLES,
} from '@/components/account/invite'
import { useAccountAction } from '@/components/account/useAccountAction'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import { useAuthStore } from '@/stores/auth'

type Mode = 'create' | 'join'

const MODES: readonly SegmentOption<Mode>[] = [
  { value: 'create', label: 'Tạo sổ mới' },
  { value: 'join', label: 'Nhập mã mời' },
]

const auth = useAuthStore()
const router = useRouter()
const { isBusy, failure, problem, run } = useAccountAction()

const pendingCode = readPendingInvite()
const mode = ref<Mode>(pendingCode ? 'join' : 'create')
const name = ref('Nhà mình')
const invite = ref(pendingCode)
const fieldError = ref<string | null>(null)

const isFormShown = computed(() => isBusy.value || auth.status === 'no-household')

async function create(): Promise<void> {
  const trimmed = name.value.trim()
  fieldError.value = trimmed ? null : remoteMessage('invalid_name')
  if (!trimmed) return
  if (await run(() => auth.createHousehold(trimmed))) {
    await router.replace('/settings/household')
  }
}

async function join(): Promise<void> {
  const code = parseInviteCode(invite.value)
  fieldError.value = code ? null : 'Dán link hoặc mã mời.'
  if (!code) return
  const isDone = await run(() => auth.acceptInvite(code))
  const isSpent = failure.value !== null && failure.value.code in SPENT_INVITE_TITLES
  if (isDone || isSpent) clearPendingInvite()
  if (isDone) await router.replace('/')
}

function submit(): Promise<void> {
  return mode.value === 'create' ? create() : join()
}
</script>

<template>
  <AuthScreen title="Sổ của gia đình" sub="Một cuốn sổ cho hai người.">
    <template v-if="isFormShown">
      <FormAlert v-if="auth.isForeignDevice" :message="remoteMessage('account_mismatch')" />
      <template v-else>
        <SegmentedControl v-model="mode" :options="MODES" label="Tạo hoặc tham gia sổ" />
        <FormAlert v-if="problem" :message="problem" />
        <form class="auth__form" novalidate @submit.prevent="submit">
          <div class="card form">
            <AuthField
              v-if="mode === 'create'"
              v-model="name"
              label="Tên sổ"
              placeholder="Ví dụ: Nhà Minh và Lan"
              :error="fieldError"
            />
            <AuthField v-else v-model="invite" label="Link hoặc mã mời" :error="fieldError" />
          </div>
          <button type="submit" class="btn btn--primary btn--block" :disabled="isBusy">
            {{ mode === 'create' ? 'Tạo sổ' : 'Tham gia sổ chung' }}
          </button>
        </form>
      </template>
      <button type="button" class="btn btn--plain btn--block" @click="auth.signOut()">
        Đăng xuất
      </button>
    </template>
    <AccountNotice v-else />
  </AuthScreen>
</template>
