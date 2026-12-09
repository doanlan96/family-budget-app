import type { ManifestOptions } from 'vite-plugin-pwa'

/** Default preset (Xanh biển), light scheme: its page background and accent (DESIGN section 3). */
export const MANIFEST_BACKGROUND = '#f1f6f8'
export const MANIFEST_THEME = '#f1f6f8'

export const manifest: Partial<ManifestOptions> = {
  name: 'Sổ Nhà',
  short_name: 'Sổ Nhà',
  description: 'Thu chi của hai vợ chồng, trong một cuốn sổ.',
  lang: 'vi',
  dir: 'ltr',
  start_url: '/',
  scope: '/',
  id: '/',
  display: 'standalone',
  orientation: 'portrait',
  theme_color: MANIFEST_THEME,
  background_color: MANIFEST_BACKGROUND,
  icons: [
    { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}
