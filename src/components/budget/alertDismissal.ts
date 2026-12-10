/**
 * Remembers which month's budget alert the user closed, in localStorage `sonha.budgetAlertDismissed`:
 * `{ "2026-12": "warning" }`. The value is the worst state that was dismissed, so closing a
 * warning does not hide a later "over": the banner returns when things get worse. Only the last
 * 12 months are kept. Anything that is not exactly this shape is dropped, and a storage that
 * throws (private mode, quota) just means the dismissal lasts until the page is reloaded.
 */
import type { YearMonth } from '@/data/types'
import { type BudgetState, severityOf } from '@/domain/budget'
import { isYearMonth } from '@/domain/dates'

export const DISMISSED_KEY = 'sonha.budgetAlertDismissed'
export const MAX_KEPT_MONTHS = 12

/** Only alerting states can be dismissed. */
export type AlertState = Exclude<BudgetState, 'ok'>
export type DismissedMap = Record<YearMonth, AlertState>

function isAlertState(value: unknown): value is AlertState {
  return value === 'warning' || value === 'over'
}

/** Keeps the entries with a valid month and a valid state; at most the latest 12 months. */
export function sanitizeDismissed(value: unknown): DismissedMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const clean: DismissedMap = {}
  for (const [month, state] of Object.entries(value)) {
    if (isYearMonth(month) && isAlertState(state)) clean[month] = state
  }
  const latest = Object.keys(clean).sort().slice(-MAX_KEPT_MONTHS)
  return Object.fromEntries(latest.map((month) => [month, clean[month] as AlertState]))
}

export function readDismissed(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): DismissedMap {
  try {
    const raw = storage.getItem(DISMISSED_KEY)
    return raw === null ? {} : sanitizeDismissed(JSON.parse(raw))
  } catch {
    return {}
  }
}

/** Returns false when the storage refused (the caller keeps the value in memory). */
export function writeDismissed(
  map: DismissedMap,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): boolean {
  try {
    storage.setItem(DISMISSED_KEY, JSON.stringify(map))
    return true
  } catch {
    return false
  }
}

/** True when `month` was dismissed at `state` or worse. */
export function isAlertDismissed(map: DismissedMap, month: YearMonth, state: AlertState): boolean {
  const seen = map[month]
  return seen !== undefined && severityOf(seen) >= severityOf(state)
}

/** The map with `month` dismissed at `state` (never lowers an existing, worse dismissal). */
export function withDismissal(
  map: DismissedMap,
  month: YearMonth,
  state: AlertState,
): DismissedMap {
  const seen = map[month]
  const next = seen !== undefined && severityOf(seen) > severityOf(state) ? seen : state
  return sanitizeDismissed({ ...map, [month]: next })
}
