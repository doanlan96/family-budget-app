import type { RemoteErrorCode, RemoteErrorKind } from '../remote/types'
import type { IsoTimestamp } from '../types'

/**
 * - `idle`: nothing running; either synced or nothing pending.
 * - `syncing`: a push/pull cycle is in flight.
 * - `offline`: no network (browser says so, or a call failed that way). Retries on its own.
 * - `error`: the last cycle failed. `issue.kind` says whether it retries by itself.
 * - `disabled`: no account (or Supabase not configured): the app is local-only.
 */
export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'disabled'

export interface SyncIssue {
  kind: RemoteErrorKind
  code: RemoteErrorCode
  /** How many local rows the server refused (fatal errors skip the row and carry on). */
  rejectedRows: number
}

export interface SyncState {
  status: SyncStatus
  /** Local rows not yet confirmed by the server. */
  pending: number
  lastSyncedAt: IsoTimestamp | null
  issue: SyncIssue | null
  /** Epoch ms of the next automatic retry after a failure, else null. */
  nextRetryAt: number | null
}

export const DISABLED_SYNC_STATE: SyncState = {
  status: 'disabled',
  pending: 0,
  lastSyncedAt: null,
  issue: null,
  nextRetryAt: null,
}

/** Result of one `syncNow()`. */
export type SyncOutcome = 'ok' | 'offline' | 'failed' | 'stopped'

/** The browser facts the engine depends on, injectable so tests need no window. */
export interface EngineEnv {
  isOnline: () => boolean
  isVisible: () => boolean
  listen: (event: 'online' | 'offline' | 'visibilitychange', handler: () => void) => () => void
}

export function browserEnv(): EngineEnv {
  return {
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    isVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
    listen: (event, handler) => {
      const target = event === 'visibilitychange' ? document : window
      target.addEventListener(event, handler)
      return () => target.removeEventListener(event, handler)
    },
  }
}
