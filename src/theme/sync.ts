/**
 * Phase 2 seam: syncing the theme to the user's profile (DESIGN section 10, decision 6:
 * per person, synced, cached in localStorage so the first paint has no flash).
 *
 * Nothing is synced in phase 0b. To add sync later:
 *   1. Implement `ThemeSyncAdapter` (save = update the profile row's theme column).
 *   2. After login, call `useThemeStore().setSyncAdapter(adapter)`.
 *   3. Fetch the profile theme and pass it to `useThemeStore().applyRemote(row.theme)`.
 *      `applyRemote` validates the data, applies it and caches it locally, without echoing
 *      it back through `adapter.save`.
 *   4. On logout call `setSyncAdapter(null)`; the local cache stays so the next paint is themed.
 * localStorage stays the source for the first paint; the remote value only corrects it.
 */
import type { ThemeSettings } from './types'

export type ThemeSyncAdapter = {
  /** Called after every local change. Errors are swallowed by the store (local state wins). */
  save: (settings: ThemeSettings) => Promise<void>
}
