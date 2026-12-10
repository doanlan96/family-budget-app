// Dev-only page for looking at the charts: http://localhost:5173/src/charts-preview/index.html
// Nothing in the app imports this folder, so it is not part of the production bundle.
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import '@/styles/main.scss'
import './preview.scss'
import ChartsPreview from './ChartsPreview.vue'

const app = createApp(ChartsPreview)
app.use(createPinia())
app.mount('#app')
