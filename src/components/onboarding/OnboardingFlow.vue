<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { IconName } from '@/components/icons'
import { useRadioKeys } from '@/composables/useRadioKeys'
import { useOnboardingStore } from '@/stores/onboarding'
import { PRESETS } from '@/theme/presets'
import { useThemeStore } from '@/theme/store'
import type { PresetId } from '@/theme/types'

type Step = { icon: IconName; title: string; text: string; hasColors?: boolean }

const STEPS: readonly Step[] = [
  {
    icon: 'plus',
    title: 'Ghi một khoản trong 5 giây',
    text: 'Nhập số tiền, chọn danh mục, bấm Lưu. Ngày và danh mục dùng gần nhất đã được chọn sẵn.',
  },
  {
    icon: 'users',
    title: 'Hai người, một cuốn sổ',
    text: 'Mời vợ/chồng bằng một link. Ai ghi gì cũng hiện trên cả hai máy, mất mạng thì gửi sau.',
  },
  {
    icon: 'palette',
    title: 'Chọn màu bạn thích',
    text: 'Đổi lúc nào cũng được trong Cài đặt.',
    hasColors: true,
  },
]

const onboarding = useOnboardingStore()
const theme = useThemeStore()

const index = ref(0)
const step = computed(() => STEPS[index.value] as Step)
const isLast = computed(() => index.value === STEPS.length - 1)
const heading = ref<HTMLElement | null>(null)

function focusHeading(): void {
  heading.value?.focus({ preventScroll: true })
}
onMounted(focusHeading)

async function next(): Promise<void> {
  if (isLast.value) {
    onboarding.finish()
    return
  }
  index.value += 1
  await nextTick()
  focusHeading()
}

const presetIds: readonly PresetId[] = PRESETS.map((preset) => preset.id)
const onSwatchKeydown = useRadioKeys<PresetId>({
  values: () => presetIds,
  current: () => theme.preset,
  select: (id) => theme.setPreset(id),
})
/** The checked colour is the tab stop; with a custom accent (none checked) the first one is. */
const tabStop = computed(() => (presetIds.includes(theme.preset) ? theme.preset : presetIds[0]))
</script>

<template>
  <main class="screen onboarding">
    <div class="onboarding__top">
      <button
        v-if="!isLast"
        type="button"
        class="btn btn--plain onboarding__skip"
        @click="onboarding.finish()"
      >
        Bỏ qua
      </button>
    </div>

    <div class="scroll onboarding__scroll">
      <div :key="index" class="onboarding__step">
        <span class="onboarding__art" aria-hidden="true"><AppIcon :name="step.icon" /></span>
        <h1 ref="heading" class="onboarding__title" tabindex="-1">{{ step.title }}</h1>
        <p class="onboarding__text">{{ step.text }}</p>
        <div
          v-if="step.hasColors"
          class="color-dots"
          role="radiogroup"
          aria-label="Màu chủ đạo"
          @keydown="onSwatchKeydown"
        >
          <button
            v-for="preset in PRESETS"
            :key="preset.id"
            type="button"
            class="color-dots__btn"
            role="radio"
            :aria-checked="theme.preset === preset.id"
            :aria-label="preset.name"
            :tabindex="tabStop === preset.id ? 0 : -1"
            @click="theme.setPreset(preset.id)"
          >
            <span
              class="color-dots__fill"
              :data-preset="preset.id"
              :data-scheme="theme.resolvedScheme"
            >
              <AppIcon v-if="theme.preset === preset.id" name="check" />
            </span>
          </button>
        </div>
      </div>
    </div>

    <footer class="onboarding__foot">
      <div class="onboarding__dots" role="img" :aria-label="`Bước ${index + 1} trên 3`">
        <i v-for="(item, i) in STEPS" :key="item.title" :class="{ 'is-on': i === index }" />
      </div>
      <button type="button" class="btn btn--primary btn--block" @click="next">
        {{ isLast ? 'Bắt đầu' : 'Tiếp tục' }}
      </button>
    </footer>
  </main>
</template>
