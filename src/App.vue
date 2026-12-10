<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppTabBar from '@/components/AppTabBar.vue'
import OnboardingFlow from '@/components/onboarding/OnboardingFlow.vue'
import OnboardingInstallHint from '@/components/onboarding/OnboardingInstallHint.vue'
import UpdateToast from '@/components/UpdateToast.vue'
import { useRouteFocus } from '@/composables/useRouteFocus'
import { useOnboardingStore } from '@/stores/onboarding'
import { useThemeStore } from '@/theme/store'

const route = useRoute()
const router = useRouter()
const theme = useThemeStore()
const onboarding = useOnboardingStore()

useRouteFocus(router)

/** The introduction replaces the whole app, so nothing behind it can be reached or focused. */
const isAppShown = computed(() => !onboarding.isOpen && !onboarding.isChecking)
const hasTabBar = computed(() => isAppShown.value && route.meta.tab !== undefined)
</script>

<template>
  <!-- Vant's own dark styles follow the same scheme as our data-scheme attribute -->
  <van-config-provider :theme="theme.resolvedScheme" class="app" :class="{ 'has-tabbar': hasTabBar }">
    <OnboardingFlow v-if="onboarding.isOpen" />
    <RouterView v-else-if="isAppShown" />
    <AppTabBar v-if="hasTabBar" />
    <OnboardingInstallHint v-if="onboarding.isInstallHintDue" />
    <UpdateToast />
  </van-config-provider>
</template>
