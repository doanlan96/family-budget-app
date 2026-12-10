<script setup lang="ts">
import AuthField from './AuthField.vue'
import { MIN_PASSWORD, type NewAccountErrors } from './accountFields'

defineProps<{ errors: NewAccountErrors }>()

const displayName = defineModel<string>('displayName', { required: true })
const email = defineModel<string>('email', { required: true })
const password = defineModel<string>('password', { required: true })
</script>

<template>
  <AuthField
    v-model="displayName"
    label="Tên của bạn"
    autocomplete="name"
    placeholder="Ví dụ: Lan"
    :error="errors.displayName"
  />
  <AuthField
    v-model="email"
    label="Email"
    type="email"
    autocomplete="username"
    placeholder="ten@email.com"
    :error="errors.email"
  />
  <AuthField
    v-model="password"
    label="Mật khẩu"
    type="password"
    autocomplete="new-password"
    :placeholder="`Ít nhất ${MIN_PASSWORD} ký tự`"
    :error="errors.password"
  />
</template>
