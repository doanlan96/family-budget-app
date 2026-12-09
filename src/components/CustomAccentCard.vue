<script setup lang="ts">
import { computed } from 'vue'
import { contrast, WHITE } from '@/theme/color'
import { presetBg } from '@/theme/presets'
import { useThemeStore } from '@/theme/store'

const theme = useThemeStore()

const readout = computed(() => {
  const roles = theme.activeAccent
  if (!roles) return null
  const bg = presetBg('custom', theme.resolvedScheme)
  return {
    roles,
    buttonText: roles.onAccent.toLowerCase() === WHITE ? 'trắng' : 'đen',
    buttonRatio: contrast(roles.accent, roles.onAccent).toFixed(1),
    textRatio: contrast(roles.accentText, bg).toFixed(1),
  }
})

function onPick(event: Event): void {
  theme.setCustomAccent((event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="card custom">
    <label class="custom__row" for="custom-accent">
      <span class="cell__body">
        <span class="cell__title">Màu tuỳ chỉnh</span>
        <span class="cell__sub">Chữ luôn tự đổi trắng hoặc đen cho dễ đọc</span>
      </span>
      <input
        id="custom-accent"
        class="color-input"
        type="color"
        :value="theme.customAccent"
        aria-label="Chọn màu tuỳ chỉnh"
        @input="onPick"
      />
    </label>
    <ul v-if="readout" class="readout">
      <li>
        <span
          class="readout__sample"
          :style="{ '--c': readout.roles.accent, '--t': readout.roles.onAccent }"
        >Aa</span>
        <span>Chữ trên nút: <strong>{{ readout.buttonText }} · {{ readout.buttonRatio }}:1</strong></span>
      </li>
      <li>
        <span
          class="readout__sample readout__sample--text"
          :style="{ '--c': readout.roles.accentText }"
        >Aa</span>
        <span>Chữ màu nhấn trên nền: <strong>{{ readout.textRatio }}:1</strong></span>
      </li>
    </ul>
  </div>
</template>
