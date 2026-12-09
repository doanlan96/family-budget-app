/*
 * Applies the saved theme to <html> before first paint (loaded synchronously from <head>).
 * External file on purpose: no inline script, so the CSP can stay `script-src 'self'`.
 *
 * Keep in sync with src/theme/storage.ts (key, validation), src/theme/presets.ts (BG table) and
 * src/theme/store.ts (what gets applied); src/theme/themeInit.test.ts guards the BG table and
 * the behaviour. The Pinia theme store takes over once the app boots and applies the same values.
 * With nothing valid stored the defaults (ocean, auto) still resolve the OS scheme here, so a
 * dark-mode phone never paints light first.
 */
;(() => {
  const HEX = /^#[0-9a-fA-F]{6}$/
  const DEFAULT = { preset: 'ocean', scheme: 'auto', customAccent: '#0b6b86' }
  const PRESETS = ['ocean', 'forest', 'violet', 'orange', 'rose', 'slate', 'custom']
  const SCHEMES = ['auto', 'light', 'dark']
  // page background per preset and scheme (custom uses the slate neutrals)
  const BG = {
    ocean: { light: '#f1f6f8', dark: '#0c1519' },
    forest: { light: '#f2f7f3', dark: '#0c1610' },
    violet: { light: '#f5f3fa', dark: '#120f1b' },
    orange: { light: '#f9f4ef', dark: '#17110c' },
    rose: { light: '#faf3f5', dark: '#170e12' },
    slate: { light: '#f4f5f6', dark: '#0f1114' },
  }
  const ROLE_VARS = {
    accent: '--accent',
    onAccent: '--on-accent',
    accentText: '--accent-text',
    accentSoft: '--accent-soft',
  }

  function readSaved() {
    try {
      const saved = JSON.parse(window.localStorage.getItem('sonha.theme'))
      const isValid =
        saved &&
        typeof saved === 'object' &&
        !Array.isArray(saved) &&
        PRESETS.includes(saved.preset) &&
        SCHEMES.includes(saved.scheme) &&
        typeof saved.customAccent === 'string' &&
        HEX.test(saved.customAccent)
      return isValid ? saved : DEFAULT
    } catch (_error) {
      return DEFAULT
    }
  }

  function resolveScheme(mode) {
    if (mode !== 'auto') return mode
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  function applyCustomRoles(root, roles) {
    if (!roles) return
    for (const key of Object.keys(ROLE_VARS)) {
      if (typeof roles[key] === 'string' && HEX.test(roles[key])) {
        root.style.setProperty(ROLE_VARS[key], roles[key])
      }
    }
  }

  const theme = readSaved()
  const scheme = resolveScheme(theme.scheme)
  const root = document.documentElement
  root.setAttribute('data-scheme', scheme)
  root.setAttribute('data-preset', theme.preset)
  if (theme.preset === 'custom') applyCustomRoles(root, theme.derived?.[scheme])

  const bg = BG[theme.preset === 'custom' ? 'slate' : theme.preset][scheme]
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', bg)
  }
})()
