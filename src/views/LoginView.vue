<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AccountNotice from '@/components/account/AccountNotice.vue'
import AuthField from '@/components/account/AuthField.vue'
import AuthScreen from '@/components/account/AuthScreen.vue'
import FormAlert from '@/components/account/FormAlert.vue'
import { useAccountAction } from '@/components/account/useAccountAction'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { isBusy, failure, problem, run } = useAccountAction()

const email = ref('')
const password = ref('')
const isIncomplete = ref(false)

const isFormShown = computed(() => isBusy.value || auth.canSignIn)
const isWrongPassword = computed(() => failure.value?.code === 'invalid_credentials')
const sessionNote = computed(() =>
  auth.status === 'signed-out' && auth.error
    ? 'Phiên đăng nhập đã hết. Đăng nhập lại để đồng bộ.'
    : null,
)
const alert = computed(() => {
  if (isIncomplete.value) return 'Nhập email và mật khẩu.'
  return problem.value ?? sessionNote.value
})

async function submit(): Promise<void> {
  isIncomplete.value = !email.value.trim() || !password.value
  if (isIncomplete.value) return
  const isDone = await run(() => auth.signIn(email.value, password.value))
  // Signed in but the household failed to load: the setup screen shows the retry.
  if (!isDone && !auth.user) return
  await router.replace(auth.household ? '/' : '/household/setup')
}
</script>

<template>
  <AuthScreen title="Sổ Nhà" sub="Thu chi của hai vợ chồng, trong một cuốn sổ.">
    <template v-if="isFormShown">
      <FormAlert v-if="alert" :message="alert" />
      <form class="auth__form" novalidate @submit.prevent="submit">
        <div class="card form">
          <AuthField
            v-model="email"
            label="Email"
            type="email"
            autocomplete="username"
            placeholder="ten@email.com"
            :is-invalid="isWrongPassword"
          />
          <AuthField
            v-model="password"
            label="Mật khẩu"
            type="password"
            autocomplete="current-password"
            :is-invalid="isWrongPassword"
          />
        </div>
        <button type="submit" class="btn btn--primary btn--block" :disabled="isBusy">
          {{ isBusy ? 'Đang đăng nhập...' : 'Đăng nhập' }}
        </button>
      </form>
      <RouterLink to="/signup" class="auth__alt">Tạo sổ mới cho gia đình</RouterLink>
    </template>
    <AccountNotice v-else />
  </AuthScreen>
</template>
