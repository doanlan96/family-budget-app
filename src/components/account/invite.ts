/** Invite links and the code waiting to be used (it must survive the e-mail confirmation trip). */
import type { RemoteErrorCode } from '@/data/remote/types'

const PENDING_KEY = 'sonha.invite.pending'

/** After one of these the code is useless: forget it and ask for a new link. */
export const SPENT_INVITE_TITLES: Partial<Record<RemoteErrorCode, string>> = {
  invalid_invite: 'Mã mời không đúng',
  invite_used: 'Link đã được dùng',
  invite_expired: 'Link đã hết hạn',
  household_full: 'Sổ đã đủ hai người',
}

/** Accepts the bare code or the whole link. */
export function parseInviteCode(input: string): string {
  const parts = input.trim().split(/[#/]/).filter(Boolean)
  return (parts[parts.length - 1] ?? '').toLowerCase()
}

/** The code sits in the fragment, so it never reaches server logs or a referrer. */
export function inviteLink(code: string): string {
  return `${window.location.origin}/invite#${code}`
}

export function readPendingInvite(): string {
  try {
    return window.localStorage.getItem(PENDING_KEY) ?? ''
  } catch {
    return ''
  }
}

export function savePendingInvite(code: string): void {
  try {
    window.localStorage.setItem(PENDING_KEY, code)
  } catch {
    // Storage blocked: the person opens the link again.
  }
}

export function clearPendingInvite(): void {
  try {
    window.localStorage.removeItem(PENDING_KEY)
  } catch {
    // Nothing to clean up.
  }
}
