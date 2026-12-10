import type { Uuid } from '@/data/types'

export interface AuthorInfo {
  /** One letter for the avatar. */
  initial: string
  /** Spoken and detail-screen name. */
  name: string
  /** 1 = the owner of this device, 2 = the other person (two avatar tones). */
  tone: 1 | 2
}

/**
 * Who entered a transaction. `createdBy === null` is the owner of this device before any login
 * (docs/DATA-LAYER.md). After sync, rows carry a user id; until the account feature can map ids
 * to member names this returns a neutral label. This is the one function the account feature
 * replaces: every screen asks here.
 */
export function authorInfo(createdBy: Uuid | null): AuthorInfo {
  if (createdBy === null) return { initial: 'B', name: 'Bạn', tone: 1 }
  return { initial: 'N', name: 'Người cùng sổ', tone: 2 }
}
