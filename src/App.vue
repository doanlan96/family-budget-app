<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppTabBar from '@/components/AppTabBar.vue'
import UpdateToast from '@/components/UpdateToast.vue'
import { useRouteFocus } from '@/composables/useRouteFocus'
import { useThemeStore } from '@/theme/store'

const route = useRoute()
const router = useRouter()
const theme = useThemeStore()

useRouteFocus(router)

const hasTabBar = computed(() => route.meta.tab !== undefined)
</script>

<template>
  <!-- Vant's own dark styles follow the same scheme as our data-scheme attribute -->
  <van-config-provider :theme="theme.resolvedScheme" class="app" :class="{ 'has-tabbar': hasTabBar }">
    <RouterView />
    <AppTabBar v-if="hasTabBar" />
    <UpdateToast />
  </van-config-provider>
</template>
