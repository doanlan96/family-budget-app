import { fileURLToPath, URL } from 'node:url'
import { VantResolver } from '@vant/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { manifest } from './pwa-manifest.ts'

/**
 * Vant's Popup pulls in its icon CSS, whose @font-face embeds a ~100 KB font and falls back to
 * a CDN URL (blocked by our CSP, and a needless network request). The app draws its own SVG
 * icons, so drop the rule from the final CSS.
 */
function stripVantIconFont(): Plugin {
  return {
    name: 'strip-vant-icon-font',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.css')) continue
        const css = String(file.source)
        file.source = css.replace(/@font-face\{[^}]*font-family:\s*vant-icon[^}]*\}/g, '')
      }
    },
  }
}

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // The Supabase client is a third of the first download and rarely changes: its own file
        // keeps it cached across app updates. Still loaded at startup, and precached like the rest.
        codeSplitting: {
          groups: [{ name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ }],
        },
      },
    },
  },
  plugins: [
    vue(),
    stripVantIconFont(),
    Components({
      resolvers: [VantResolver()],
      dts: 'src/components.d.ts',
    }),
    VitePWA({
      // "prompt": a new version waits until the user taps the update toast, so an update never
      // reloads the page in the middle of typing a transaction.
      registerType: 'prompt',
      injectRegister: false,
      manifest,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        // iOS reads its launch image when the app is added to the Home Screen: no need to precache.
        globIgnores: ['apple-splash-*.png'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
