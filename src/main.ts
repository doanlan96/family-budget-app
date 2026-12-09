import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { useInstallPrompt } from './composables/useInstallPrompt'
import { createAppRouter } from './router'
import { useThemeStore } from './theme/store'
import './styles/main.scss'

const app = createApp(App)
app.use(createPinia())
app.use(createAppRouter())

// Apply the saved theme before the first render (public/theme-init.js already did it before paint).
useThemeStore()
// Start listening for beforeinstallprompt now: it can fire before any screen is mounted.
useInstallPrompt()

app.mount('#app')
