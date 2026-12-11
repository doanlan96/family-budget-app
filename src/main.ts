import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { recordVisit } from './composables/useInstallBanner'
import { useInstallPrompt } from './composables/useInstallPrompt'
import { onDeviceWiped } from './data/wipeDevice'
import { createAppRouter } from './router'
import { useAuthStore } from './stores/auth'
import { useLedgerStore } from './stores/ledger'
import { useOnboardingStore } from './stores/onboarding'
import { startRecurring } from './stores/startRecurring'
import { useThemeStore } from './theme/store'
import './styles/main.scss'

const app = createApp(App)
app.use(createPinia())
app.use(createAppRouter())

// Apply the saved theme before the first render (public/theme-init.js already did it before paint).
useThemeStore()
// Start listening for beforeinstallprompt now: it can fire before any screen is mounted.
useInstallPrompt()

// Counts toward the install banner, and decides before the first render whether this could be a
// fresh install (the introduction then opens instead of the home screen).
recordVisit()
useOnboardingStore()
  .start(window.location)
  .catch(() => undefined)

app.mount('#app')

// Another tab wiped this device: start over rather than keep showing deleted data.
onDeviceWiped(() => window.location.replace(import.meta.env.BASE_URL))

// Open the local ledger after the first paint. Screens render from `ready: false`; a storage
// failure only sets `error` on the store, it never stops the app.
useLedgerStore()
  .init()
  .catch(() => undefined)

// Restore the session once the ledger is open (`init` waits for it). Offline or unconfigured, the
// app stays local-only.
useAuthStore()
  .init()
  .catch(() => undefined)

// Generate due recurring transactions once the ledger is open, and whenever the app returns.
startRecurring()
