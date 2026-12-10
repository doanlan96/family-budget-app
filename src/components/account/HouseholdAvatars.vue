<script setup lang="ts">
import { computed } from 'vue'
import AuthorAvatar from '@/components/ledger/AuthorAvatar.vue'
import { useAuthStore } from '@/stores/auth'

withDefaults(defineProps<{ size?: 'md' | 'lg' }>(), { size: 'md' })

const auth = useAuthStore()
const members = computed(() => auth.household?.members ?? [])
const names = computed(() => members.value.map((m) => m.displayName).join(', '))
</script>

<template>
  <span v-if="members.length" class="avatars">
    <AuthorAvatar
      v-for="member in members"
      :key="member.userId"
      :created-by="member.userId"
      :size="size"
    />
    <span class="sr-only">Sổ chung của {{ names }}</span>
  </span>
</template>
