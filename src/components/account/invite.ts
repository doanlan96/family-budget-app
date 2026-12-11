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

/**
 * Code and inviter name sit in the fragment, so they never reach server logs or a referrer. The
 * name is only a greeting: whoever sends the link can write anything there.
 */
export function inviteLink(code: string, inviterName = ''): string {
  const name = inviterName.replace(/[/#]/g, ' ').trim()
  const from = name ? `from=${encodeURIComponent(name)}/` : ''
  return `${window.location.origin}/invite#${from}${code}`
}

/** The inviter's name from a link or its fragment; empty when there is none. */
export function parseInviterName(input: string): string {
  const raw = /#from=([^/]+)\//.exec(input)?.[1] ?? ''
  try {
    return decodeURIComponent(raw).trim().slice(0, 60)
  } catch {
    // Already decoded by the router and holding a literal '%'.
    return raw.trim().slice(0, 60)
  }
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
