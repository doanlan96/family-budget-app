<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AccountNotice from '@/components/account/AccountNotice.vue'
import AuthField from '@/components/account/AuthField.vue'
import AuthScreen from '@/components/account/AuthScreen.vue'
import { remoteMessage } from '@/components/account/accountCopy'
import {
  checkNewAccount,
  type NewAccount,
  type NewAccountErrors,
} from '@/components/account/accountFields'
import ConfirmEmail from '@/components/account/ConfirmEmail.vue'
import FormAlert from '@/components/account/FormAlert.vue'
import {
  clearPendingInvite,
  parseInviteCode,
  parseInviterName,
  readPendingInvite,
  SPENT_INVITE_TITLES,
  savePendingInvite,
} from '@/components/account/invite'
import NewAccountFields from '@/components/account/NewAccountFields.vue'
import { useAccountAction } from '@/components/account/useAccountAction'
import { RemoteError } from '@/data/remote/types'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { isBusy, failure, problem, run } = useAccountAction()

const linkCode = computed(() => parseInviteCode(route.hash))
const input = ref('')
const inviter = computed(() => parseInviterName(route.hash || input.value))
const fields = reactive<NewAccount>({ displayName: '', email: '', password: '' })
const errors = ref<NewAccountErrors>({})
const codeError = ref<string | null>(null)
const isAwaitingEmail = ref(false)

watch(
  linkCode,
  (code) => {
    if (code) savePendingInvite(code)
    input.value = code || readPendingInvite()
  },
  { immediate: true },
)

const spentTitle = computed(() =>
  failure.value ? (SPENT_INVITE_TITLES[failure.value.code] ?? null) : null,
)
const isFormShown = computed(
  () => isBusy.value || (auth.canSignIn && !auth.user) || auth.status === 'no-household',
)
const heading = computed(() => spentTitle.value ?? 'Tham gia sổ chung')

async function join(code: string): Promise<void> {
  if (!auth.user) {
    isAwaitingEmail.value = await auth.signUp({ ...fields })
    if (isAwaitingEmail.value) return
  }
  // Check before the RPC: a used invite cannot be given back.
  if (auth.isForeignDevice) throw new RemoteError('fatal', 'account_mismatch')
  await auth.acceptInvite(code)
}

async function submit(): Promise<void> {
  const code = parseInviteCode(input.value)
  codeError.value = code ? null : 'Dán link hoặc mã mời.'
  errors.value = auth.user ? {} : checkNewAccount(fields)
  if (!code || Object.keys(errors.value).length > 0) return
  savePendingInvite(code)
  const isDone = await run(() => join(code))
  if (isAwaitingEmail.value) return
  // `household` set after a failure means the join itself worked.
  if (isDone || spentTitle.value || auth.household) clearPendingInvite()
  if (isDone) await router.replace('/')
}
</script>

<template>
  <AuthScreen :title="heading" back-to="/login">
    <ConfirmEmail v-if="isAwaitingEmail" :email="fields.email.trim()" />

    <div v-else-if="spentTitle" class="account-notice">
      <p class="card account-notice__text" role="alert">
        Link mời chỉ dùng được một lần trong 7 ngày. Nhờ người mời gửi lại link mới nhé.
      </p>
      <RouterLink
        :to="auth.user ? '/household/setup' : '/login'"
        class="btn btn--primary btn--block"
      >
        {{ auth.user ? 'Nhập mã khác' : 'Về trang đăng nhập' }}
      </RouterLink>
    </div>

    <!-- This device holds another account's book: signing out is the only way forward. -->
    <template v-else-if="auth.isForeignDevice">
      <FormAlert :message="remoteMessage('account_mismatch')" />
      <button type="button" class="btn btn--primary btn--block" @click="auth.signOut()">
        Đăng xuất
      </button>
    </template>

    <template v-else-if="isFormShown">
      <p class="auth__sub">
        <template v-if="inviter">{{ inviter }} mời bạn. </template>
        Cả hai cùng ghi thu chi trong một cuốn sổ. Mọi thay đổi hiện trên máy của nhau.
      </p>
      <FormAlert v-if="problem" :message="problem" />
      <form class="auth__form" novalidate @submit.prevent="submit">
        <div v-if="!linkCode || !auth.user" class="card form">
          <AuthField
            v-if="!linkCode"
            v-model="input"
            label="Link hoặc mã mời"
            :error="codeError"
          />
          <NewAccountFields
            v-if="!auth.user"
            v-model:display-name="fields.displayName"
            v-model:email="fields.email"
            v-model:password="fields.password"
            :errors="errors"
          />
        </div>
        <button type="submit" class="btn btn--primary btn--block" :disabled="isBusy">
          {{ isBusy ? 'Đang tham gia...' : 'Tham gia sổ chung' }}
        </button>
      </form>
      <RouterLink v-if="!auth.user" to="/login" class="auth__alt">Tôi đã có tài khoản</RouterLink>
    </template>

    <AccountNotice v-else />
  </AuthScreen>
</template>
