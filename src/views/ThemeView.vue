<script setup lang="ts">
import { computed } from 'vue'
import CustomAccentCard from '@/components/CustomAccentCard.vue'
import ScreenLayout from '@/components/ScreenLayout.vue'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import ThemePreview from '@/components/ThemePreview.vue'
import ThemeSwatch from '@/components/ThemeSwatch.vue'
import { useRadioKeys } from '@/composables/useRadioKeys'
import { CUSTOM_PRESET_NAME, deriveCustomAccents, PRESETS } from '@/theme/presets'
import { useThemeStore } from '@/theme/store'
import type { PresetId, SchemeMode } from '@/theme/types'

const theme = useThemeStore()

const MODES: readonly SegmentOption<SchemeMode>[] = [
  { value: 'auto', label: 'Tự động' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
]

const customRoles = computed(() => deriveCustomAccents(theme.customAccent))
const osHint = computed(() =>
  theme.scheme === 'auto'
    ? `Đang theo hệ thống: ${theme.resolvedScheme === 'dark' ? 'Tối' : 'Sáng'}`
    : '',
)

const scheme = computed<SchemeMode>({
  get: () => theme.scheme,
  set: (value) => theme.setScheme(value),
})

const presetIds: readonly PresetId[] = [...PRESETS.map((p) => p.id), 'custom']
const onSwatchKeydown = useRadioKeys<PresetId>({
  values: () => presetIds,
  current: () => theme.preset,
  select: (id) => select(id),
})

function select(id: PresetId): void {
  theme.setPreset(id)
}
</script>

<template>
  <ScreenLayout title="Màu và chế độ" variant="push" back-to="/settings">
    <ThemePreview />
    <h2 class="section-title">Chế độ</h2>
    <SegmentedControl v-model="scheme" :options="MODES" label="Chế độ sáng tối" />
    <p v-if="osHint" class="footnote">{{ osHint }}</p>
    <h2 class="section-title">Màu chủ đạo</h2>
    <div class="swatches" role="radiogroup" aria-label="Màu chủ đạo" @keydown="onSwatchKeydown">
      <ThemeSwatch
        v-for="preset in PRESETS"
        :key="preset.id"
        :preset="preset.id"
        :name="preset.name"
        :is-selected="theme.preset === preset.id"
        @select="select(preset.id)"
      />
      <ThemeSwatch
        preset="custom"
        :name="CUSTOM_PRESET_NAME"
        :is-selected="theme.preset === 'custom'"
        :custom-roles="customRoles"
        @select="select('custom')"
      />
    </div>
    <CustomAccentCard />
    <button type="button" class="btn btn--plain btn--block" @click="theme.reset()">
      Đặt lại mặc định
    </button>
  </ScreenLayout>
</template>
