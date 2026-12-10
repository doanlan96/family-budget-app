import { shallowRef } from 'vue'
import type { HouseholdMember } from '@/data/remote/types'
import type { Uuid } from '@/data/types'

export interface AuthorInfo {
  /** One letter for the avatar. */
  initial: string
  /** Spoken and detail-screen name. */
  name: string
  /** 1 = the owner of this device, 2 = the other person (two avatar tones). */
  tone: 1 | 2
}

export interface AuthorDirectory {
  /** The account this device's data belongs to. */
  selfId: Uuid | null
  members: readonly Pick<HouseholdMember, 'userId' | 'displayName'>[]
}

// Filled by the auth store. Kept outside Pinia so rows still render without an account.
const directory = shallowRef<AuthorDirectory>({ selfId: null, members: [] })

/** Merges: leaving `members` out keeps the names already known (e.g. after signing out). */
export function setAuthorDirectory(patch: Partial<AuthorDirectory>): void {
  directory.value = { ...directory.value, ...patch }
}

function initialOf(name: string): string {
  return Array.from(name)[0]?.toLocaleUpperCase('vi') ?? ''
}

/**
 * Who entered a transaction. `createdBy === null` is the owner of this device before any login
 * (docs/DATA-LAYER.md). After sync, rows carry a user id that is looked up in the household
 * members. Every screen asks here.
 */
export function authorInfo(createdBy: Uuid | null): AuthorInfo {
  if (createdBy === null) return { initial: 'B', name: 'Bạn', tone: 1 }
  const { selfId, members } = directory.value
  const name = members.find((m) => m.userId === createdBy)?.displayName.trim() ?? ''
  if (createdBy === selfId) return { initial: initialOf(name) || 'B', name: 'Bạn', tone: 1 }
  return { initial: initialOf(name) || 'N', name: name || 'Người cùng sổ', tone: 2 }
}
