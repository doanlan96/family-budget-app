import type { IsoTimestamp } from './types'

/** Milliseconds since the epoch; `NaN` for an unparseable value. */
export function timestampMs(value: IsoTimestamp): number {
  return Date.parse(value)
}

/**
 * Orders two timestamps by instant (the server answers `+00:00`, the app writes `Z`, so plain
 * string comparison is not enough). Falls back to string order when either is unparseable.
 */
export function compareTimestamps(a: IsoTimestamp, b: IsoTimestamp): number {
  const left = timestampMs(a)
  const right = timestampMs(b)
  if (Number.isNaN(left) || Number.isNaN(right)) return a < b ? -1 : a > b ? 1 : 0
  return left - right
}
