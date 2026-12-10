/**
 * Per-person theme sync (decision 6) through the existing seam: `ThemeSyncAdapter` on the theme
 * store pushes every local change to `profiles.theme`; `applyRemote` pulls a change made on
 * another device. localStorage stays the source of the first paint; this only corrects it.
 */
import { parseThemeSettings } from '../../theme/storage'
import type { ThemeSyncAdapter } from '../../theme/sync'
import type { ThemeSettings } from '../../theme/types'
import type { RemotePort } from '../remote/types'
import type { Uuid } from '../types'

/** What the sync needs from `useThemeStore()`. */
export interface ThemeBinding {
  snapshot: () => ThemeSettings
  applyRemote: (value: unknown) => boolean
  setSyncAdapter: (adapter: ThemeSyncAdapter | null) => void
}

const CHECK_INTERVAL_MS = 30_000

function isSameTheme(a: ThemeSettings, b: ThemeSettings): boolean {
  return a.preset === b.preset && a.scheme === b.scheme && a.customAccent === b.customAccent
}

export class ThemeSync {
  private latest: ThemeSettings | null = null
  private isDirty = false
  private flushing: Promise<void> | null = null
  /** Bumped by every local change so a slow profile load never overwrites a newer local choice. */
  private version = 0
  private lastCheckAt = Number.NEGATIVE_INFINITY
  private isStale = true

  constructor(
    private readonly remote: RemotePort,
    private readonly userId: Uuid,
    private readonly theme: ThemeBinding,
    private readonly now: () => number = Date.now,
  ) {}

  attach(): void {
    this.theme.setSyncAdapter({ save: (settings) => this.save(settings) })
  }

  detach(): void {
    this.theme.setSyncAdapter(null)
  }

  /** A realtime hint (or a reconnect): look at the profile on the next cycle. */
  markStale(): void {
    this.isStale = true
  }

  private save(settings: ThemeSettings): Promise<void> {
    this.latest = settings
    this.isDirty = true
    this.version += 1
    return this.flush()
  }

  /** One save at a time, always the newest value; a failure keeps `isDirty` for the next cycle. */
  private flush(): Promise<void> {
    if (this.flushing) return this.flushing
    const run = (async (): Promise<void> => {
      while (this.isDirty && this.latest) {
        const value = this.latest
        this.isDirty = false
        try {
          await this.remote.saveTheme(this.userId, value)
        } catch (error) {
          this.isDirty = true
          throw error
        }
      }
    })().finally(() => {
      this.flushing = null
    })
    this.flushing = run
    return run
  }

  /**
   * Called by the engine after each pull. Unsaved local changes go up first; then, at most every
   * 30 s (or when a realtime hint says so), the profile is read: a valid remote theme is applied,
   * an empty one (first login) is filled from this device.
   */
  async cycle(): Promise<void> {
    if (this.isDirty) await this.flush()
    const shouldCheck = this.isStale || this.now() - this.lastCheckAt >= CHECK_INTERVAL_MS
    if (!shouldCheck) return
    const seen = this.version
    const profile = await this.remote.loadProfile(this.userId)
    this.lastCheckAt = this.now()
    this.isStale = false
    if (!profile || seen !== this.version || this.isDirty || this.flushing) return
    const remote = parseThemeSettings(profile.theme)
    if (!remote) {
      await this.save(this.theme.snapshot())
      return
    }
    if (!isSameTheme(remote, this.theme.snapshot())) this.theme.applyRemote(profile.theme)
  }
}
