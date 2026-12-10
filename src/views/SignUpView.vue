<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import AccountNotice from '@/components/account/AccountNotice.vue'
import AuthScreen from '@/components/account/AuthScreen.vue'
import {
  checkNewAccount,
  type NewAccount,
  type NewAccountErrors,
} from '@/components/account/accountFields'
import ConfirmEmail from '@/components/account/ConfirmEmail.vue'
import FormAlert from '@/components/account/FormAlert.vue'
import NewAccountFields from '@/components/account/NewAccountFields.vue'
import { useAccountAction } from '@/components/account/useAccountAction'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const { isBusy, problem, run } = useAccountAction()

const fields = reactive<NewAccount>({ displayName: '', email: '', password: '' })
const errors = ref<NewAccountErrors>({})
const isAwaitingEmail = ref(false)

const isFormShown = computed(() => isBusy.value || auth.canSignIn)

async function submit(): Promise<void> {
  errors.value = checkNewAccount(fields)
  if (Object.keys(errors.value).length > 0) return
  const isDone = await run(async () => {
    isAwaitingEmail.value = await auth.signUp({ ...fields })
  })
  if (isAwaitingEmail.value || (!isDone && !auth.user)) return
  await router.replace('/household/setup')
}
</script>

<template>
  <AuthScreen
    title="Tạo tài khoản"
    sub="Mỗi người một tài khoản, cùng ghi vào một cuốn sổ."
    back-to="/login"
  >
    <ConfirmEmail v-if="isAwaitingEmail" :email="fields.email.trim()" />
    <template v-else-if="isFormShown">
      <FormAlert v-if="problem" :message="problem" />
      <form class="auth__form" novalidate @submit.prevent="submit">
        <div class="card form">
          <NewAccountFields
            v-model:display-name="fields.displayName"
            v-model:email="fields.email"
            v-model:password="fields.password"
            :errors="errors"
          />
        </div>
        <button type="submit" class="btn btn--primary btn--block" :disabled="isBusy">
          {{ isBusy ? 'Đang tạo...' : 'Tạo tài khoản' }}
        </button>
      </form>
      <RouterLink to="/login" class="auth__alt">Tôi đã có tài khoản</RouterLink>
    </template>
    <AccountNotice v-else />
  </AuthScreen>
</template>
