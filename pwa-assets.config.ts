import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

const ACCENT = '#0b6b86'

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: {
      ...minimal2023Preset.maskable,
      padding: 0.15,
      resizeOptions: { background: ACCENT, fit: 'contain' },
    },
    apple: {
      ...minimal2023Preset.apple,
      padding: 0,
      resizeOptions: { background: ACCENT, fit: 'contain' },
    },
  },
  images: ['public/icon.svg'],
})
