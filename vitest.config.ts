import { fileURLToPath, URL } from 'node:url'
import { VantResolver } from '@vant/auto-import-resolver'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { defineConfig } from 'vitest/config'

const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
  // The PWA plugin provides this virtual module only in the real build.
  'virtual:pwa-register/vue': fileURLToPath(
    new URL('./src/test/pwa-register-stub.ts', import.meta.url),
  ),
}

export default defineConfig({
  test: {
    passWithNoTests: true,
    // PGlite (supabase tests) is memory hungry and slow: keep concurrency low everywhere.
    maxWorkers: 2,
    projects: [
      {
        plugins: [vue(), Components({ resolvers: [VantResolver()], dts: false })],
        resolve: { alias },
        test: {
          name: 'app',
          environment: 'happy-dom',
          include: ['src/**/*.test.ts'],
          // Vant ships ES modules that import .css files: let Vite process them.
          server: { deps: { inline: [/vant/] } },
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'supabase',
          environment: 'node',
          include: ['supabase/tests/**/*.test.ts'],
          testTimeout: 120_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
})
