import {
  combinePresetAndAppleSplashScreens,
  defineConfig,
  minimal2023Preset,
  type Preset,
} from '@vite-pwa/assets-generator/config'
import { MANIFEST_BACKGROUND } from './pwa-manifest.ts'

const ACCENT = '#0b6b86'

// iOS ignores the manifest splash: it needs one startup image per iPhone screen size. These are
// the distinct sizes. index.html links the portrait files only (the app is portrait): delete the
// landscape ones the generator also writes.
const IPHONES = [
  'iPhone SE 4.7"',
  'iPhone 8 Plus',
  'iPhone XR',
  'iPhone 13 mini',
  'iPhone 14',
  'iPhone 16',
  'iPhone 16 Pro',
  'iPhone XS Max',
  'iPhone 14 Plus',
  'iPhone 16 Plus',
  'iPhone Air',
  'iPhone 16 Pro Max',
] as const

const icons: Preset = {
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
}

export default defineConfig({
  preset: combinePresetAndAppleSplashScreens(
    icons,
    {
      padding: 0.6,
      resizeOptions: { background: MANIFEST_BACKGROUND, fit: 'contain' },
      linkMediaOptions: { log: true, addMediaScreen: true, basePath: '/', xhtml: false },
    },
    [...IPHONES],
  ),
  images: ['public/icon.svg'],
})
