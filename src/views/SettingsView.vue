<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AccountSection from '@/components/account/AccountSection.vue'
import HouseholdCard from '@/components/account/HouseholdCard.vue'
import InstallSheet from '@/components/InstallSheet.vue'
import type { IconName } from '@/components/icons'
import StorageWarning from '@/components/ledger/StorageWarning.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import ScreenLayout from '@/components/ScreenLayout.vue'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import DataSection from '@/components/settings/DataSection.vue'
import { INSTALLED_HINT, installCopy, NATIVE_HINT } from '@/composables/installCopy'
import { useInstallPrompt } from '@/composables/useInstallPrompt'
import { type AfterSave, usePreferencesStore } from '@/stores/preferences'
import { presetName } from '@/theme/presets'
import { useThemeStore } from '@/theme/store'

const theme = useThemeStore()
const install = useInstallPrompt()

const MODE_NAMES = { auto: 'Tự động', light: 'Sáng', dark: 'Tối' } as const
const themeValue = computed(() => `${presetName(theme.preset)} · ${MODE_NAMES[theme.scheme]}`)

const MANAGE_LINKS: readonly { to: string; icon: IconName; title: string }[] = [
  { to: '/categories', icon: 'tag', title: 'Danh mục' },
  { to: '/budget', icon: 'target', title: 'Ngân sách' },
  { to: '/recurring', icon: 'repeat', title: 'Giao dịch định kỳ' },
]

const prefs = usePreferencesStore()
const AFTER_SAVE_OPTIONS: readonly SegmentOption<AfterSave>[] = [
  { value: 'back', label: 'Quay lại' },
  { value: 'continue', label: 'Nhập tiếp' },
]
const afterSave = computed<AfterSave>({
  get: () => prefs.afterSave,
  set: (value) => prefs.setAfterSave(value),
})
const afterSaveHint = computed(() =>
  prefs.afterSave === 'continue'
    ? 'Ở lại màn hình thêm, giữ danh mục và ngày để nhập khoản tiếp theo'
    : 'Lưu xong quay về danh sách',
)

const isSheetOpen = ref(false)
const installHint = computed(() => {
  if (install.isInstalled.value) return INSTALLED_HINT
  if (install.canPromptNatively.value) return NATIVE_HINT
  return installCopy(install.platform).rowHint
})

async function onInstall(): Promise<void> {
  const isAccepted = await install.promptInstall()
  if (isAccepted) isSheetOpen.value = false
}
</script>

<template>
  <ScreenLayout title="Cài đặt">
    <StorageWarning />
    <HouseholdCard />
    <h2 class="section-title">Giao diện</h2>
    <div class="card cells">
      <RouterLink to="/settings/theme" class="cell">
        <span class="cell__icon"><AppIcon name="palette" /></span>
        <span class="cell__body"><span class="cell__title">Màu và chế độ</span></span>
        <span class="cell__value">
          <span class="dot-accent" aria-hidden="true" />
          {{ themeValue }}
        </span>
        <AppIcon name="chevR" class="cell__chev" />
      </RouterLink>
    </div>

    <h2 class="section-title">Quản lý</h2>
    <div class="card cells">
      <RouterLink v-for="link in MANAGE_LINKS" :key="link.to" :to="link.to" class="cell">
        <span class="cell__icon"><AppIcon :name="link.icon" /></span>
        <span class="cell__body"><span class="cell__title">{{ link.title }}</span></span>
        <AppIcon name="chevR" class="cell__chev" />
      </RouterLink>
    </div>

    <h2 class="section-title">Thêm giao dịch</h2>
    <div class="card cells">
      <div class="cell cell--stack">
        <span class="cell__body">
          <span class="cell__title">Sau khi lưu</span>
          <span class="cell__sub">{{ afterSaveHint }}</span>
        </span>
        <SegmentedControl v-model="afterSave" :options="AFTER_SAVE_OPTIONS" label="Sau khi lưu" />
      </div>
    </div>

    <DataSection />

    <h2 class="section-title">Ứng dụng</h2>
    <div class="card cells">
      <div v-if="install.isInstalled.value" class="cell">
        <span class="cell__icon"><AppIcon name="phone" /></span>
        <span class="cell__body">
          <span class="cell__title">Cài vào Màn hình chính</span>
          <span class="cell__sub">{{ installHint }}</span>
        </span>
        <AppIcon name="check" class="cell__chev" />
      </div>
      <button v-else type="button" class="cell" @click="isSheetOpen = true">
        <span class="cell__icon"><AppIcon name="phone" /></span>
        <span class="cell__body">
          <span class="cell__title">Cài vào Màn hình chính</span>
          <span class="cell__sub">{{ installHint }}</span>
        </span>
        <AppIcon name="chevR" class="cell__chev" />
      </button>
    </div>

    <AccountSection />
    <ToastHost />

    <InstallSheet
      v-model:show="isSheetOpen"
      :platform="install.platform"
      :can-prompt-natively="install.canPromptNatively.value"
      @install="onInstall"
    />
  </ScreenLayout>
</template>
