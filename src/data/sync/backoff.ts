export interface BackoffOptions {
  baseMs: number
  maxMs: number
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 2_000, maxMs: 5 * 60_000 }

/**
 * Exponential backoff with "equal jitter": half the exponential delay is fixed, the other half is
 * random, so two phones that failed together do not retry in lockstep.
 * `failures` is how many attempts failed in a row (>= 1).
 */
export function backoffDelay(
  failures: number,
  options: BackoffOptions,
  random: () => number,
): number {
  const exponent = Math.min(Math.max(failures, 1) - 1, 30)
  const ceiling = Math.min(options.maxMs, options.baseMs * 2 ** exponent)
  return Math.round(ceiling / 2 + (ceiling / 2) * random())
}
