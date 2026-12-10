/**
 * Maps whatever supabase-js hands back (PostgrestError, AuthError, a thrown TypeError from fetch)
 * to the five `RemoteError` kinds. One table, tested row by row. Never reads or logs tokens.
 */
import { RemoteError, type RemoteErrorCode } from './types'

interface ErrorLike {
  name?: unknown
  message?: unknown
  code?: unknown
  status?: unknown
}

/** Domain errors raised by the RPCs: the Postgres error MESSAGE is the code. */
const RPC_CODES: Record<string, RemoteError['kind']> = {
  not_authenticated: 'auth',
  already_in_household: 'fatal',
  not_in_household: 'fatal',
  invalid_name: 'fatal',
  invalid_invite: 'fatal',
  invite_used: 'fatal',
  invite_expired: 'fatal',
  household_full: 'fatal',
}

/** GoTrue `code` values. */
const AUTH_CODES: Record<string, [RemoteError['kind'], RemoteErrorCode]> = {
  invalid_credentials: ['auth', 'invalid_credentials'],
  email_not_confirmed: ['auth', 'email_not_confirmed'],
  signup_disabled: ['fatal', 'signup_disabled'],
  email_provider_disabled: ['fatal', 'signup_disabled'],
  user_already_exists: ['fatal', 'user_exists'],
  email_exists: ['fatal', 'user_exists'],
  weak_password: ['fatal', 'weak_password'],
  over_request_rate_limit: ['retryable', 'rate_limited'],
  over_email_send_rate_limit: ['retryable', 'rate_limited'],
  session_expired: ['auth', 'jwt_expired'],
  session_not_found: ['auth', 'jwt_expired'],
  refresh_token_not_found: ['auth', 'jwt_expired'],
  refresh_token_already_used: ['auth', 'jwt_expired'],
}

const NETWORK_MESSAGE =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|network error|timeout|timed out/i

function asLike(error: unknown): ErrorLike {
  return typeof error === 'object' && error !== null ? (error as ErrorLike) : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function isNetworkFailure(error: ErrorLike, status: number | undefined): boolean {
  if (text(error.name) === 'AuthRetryableFetchError') return true
  if (status === 0 || error.status === 0) return true
  return NETWORK_MESSAGE.test(text(error.message))
}

function fromMessage(message: string): RemoteError | null {
  const trimmed = message.trim()
  const rpcKind = RPC_CODES[trimmed]
  if (rpcKind) return new RemoteError(rpcKind, trimmed as RemoteErrorCode)
  if (/invalid login credentials/i.test(message))
    return new RemoteError('auth', 'invalid_credentials')
  if (/signups? (are |is )?(not allowed|disabled)/i.test(message)) {
    return new RemoteError('fatal', 'signup_disabled')
  }
  if (/already (been )?registered/i.test(message)) return new RemoteError('fatal', 'user_exists')
  if (/email not confirmed/i.test(message)) return new RemoteError('auth', 'email_not_confirmed')
  if (/jwt expired|invalid jwt|jwt is expired/i.test(message)) {
    return new RemoteError('auth', 'jwt_expired')
  }
  if (/row-level security|violates row level security/i.test(message)) {
    return new RemoteError('auth', 'rls_violation')
  }
  // The optional signup-limit trigger surfaces as a generic database error from the auth server.
  if (/database error saving new user/i.test(message)) {
    return new RemoteError('fatal', 'signup_disabled')
  }
  return null
}

function fromCode(code: string): RemoteError | null {
  if (code === '40P01' || code === '40001') return new RemoteError('retryable', 'deadlock')
  if (code === '23505') return new RemoteError('conflict', 'unique_violation')
  if (code === '23503') return new RemoteError('fatal', 'foreign_key')
  if (code === '42501') return new RemoteError('auth', 'rls_violation')
  if (code === 'PGRST301' || code === 'PGRST303') return new RemoteError('auth', 'jwt_expired')
  if (code === 'PGRST302') return new RemoteError('auth', 'not_authenticated')
  const auth = AUTH_CODES[code]
  return auth ? new RemoteError(auth[0], auth[1]) : null
}

function fromStatus(status: number | undefined): RemoteError | null {
  if (status === undefined) return null
  if (status === 401) return new RemoteError('auth', 'not_authenticated')
  if (status === 403) return new RemoteError('auth', 'rls_violation')
  if (status === 429) return new RemoteError('retryable', 'rate_limited')
  if (status === 408 || status >= 500) return new RemoteError('retryable', 'server_error')
  return null
}

/** `status` is the HTTP status of the response when the caller has it (PostgREST errors do not carry it). */
export function mapRemoteError(error: unknown, status?: number): RemoteError {
  if (error instanceof RemoteError) return error
  const like = asLike(error)
  const effectiveStatus = status ?? (typeof like.status === 'number' ? like.status : undefined)
  const mapped =
    fromCode(text(like.code)) ??
    fromMessage(text(like.message)) ??
    (isNetworkFailure(like, effectiveStatus) ? new RemoteError('offline', 'offline') : null) ??
    fromStatus(effectiveStatus)
  if (mapped) return new RemoteError(mapped.kind, mapped.code, { cause: error })
  return new RemoteError('fatal', 'unknown', { cause: error })
}
