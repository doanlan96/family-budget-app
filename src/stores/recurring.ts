/**
 * Recurring rules at run time (phase 4). The rules themselves are edited through the ledger
 * store (`saveRule`, `setRuleActive`, `deleteRule`); this store only turns them into
 * transactions.
 *
 * Decision: occurrences are generated ON THE PHONE when the app opens (and when it becomes
 * visible again), not on a server. Two phones may therefore generate the same item. That is
 * harmless: (recurringRuleId, recurringDate) is unique in the local store and on the server, and
 * `createRecurringOccurrence` is idempotent (a soft-deleted occurrence is never re-created).
 * Everything here is deterministic: the same rule, the same date and the same clock always give
 * the same rows, so there is nothing to coordinate between devices.
 *
 * `runDue` never throws: problems end up in `issues` (per rule) and `error`.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DataError, toDataError } from '../data/errors'
import type { LedgerStorage } from '../data/storage'
import type { IsoDate, RecurringRule, Uuid } from '../data/types'
import { today } from '../domain/dates'
import { dueDates, type RecurrenceRule } from '../domain/recurrence'
import { useLedgerStore } from './ledger'

export type RuleIssueCode = 'category_missing' | 'failed'

/** Why one rule was skipped on the last run. */
export interface RuleIssue {
  ruleId: Uuid
  code: RuleIssueCode
  message: string
}

const CATEGORY_GONE_MESSAGE =
  'Danh mục của khoản này đã bị xoá hoặc đổi loại nên chưa tạo được giao dịch. Hãy chọn danh mục khác.'

function occurrenceKey(ruleId: Uuid, date: IsoDate): string {
  return `${ruleId}|${date}`
}

/** Keys of every generated transaction (deleted ones included) in `[from, to]`. */
async function existingOccurrences(
  repository: LedgerStorage,
  from: IsoDate,
  to: IsoDate,
): Promise<Set<string>> {
  const rows = await repository.listTransactions({ from, to }, { includeDeleted: true })
  const keys = new Set<string>()
  for (const row of rows) {
    if (row.recurringRuleId !== null && row.recurringDate !== null) {
      keys.add(occurrenceKey(row.recurringRuleId, row.recurringDate))
    }
  }
  return keys
}

export const useRecurringStore = defineStore('recurring', () => {
  const ledger = useLedgerStore()

  const isRunning = ref(false)
  const issues = ref<RuleIssue[]>([])
  /** Transactions created by the last `runDue()` (0 when nothing was due). */
  const lastCreated = ref(0)
  const error = ref<string | null>(null)
  /** One-line result of the last run that created something; the list screen shows and clears it. */
  const notice = ref<string | null>(null)

  let inflight: Promise<number> | null = null
  let isRerunQueued = false

  const issueByRule = computed(() => new Map(issues.value.map((issue) => [issue.ruleId, issue])))

  /** One rule: creates its missing occurrences. Returns how many were created. */
  async function generateFor(
    options: { repository: LedgerStorage; rule: RecurringRule; todayDate: IsoDate },
    state: { existing: Set<string>; usableCategories: Map<Uuid, string>; nowIso: string },
    found: RuleIssue[],
  ): Promise<number> {
    const { repository, rule, todayDate } = options
    if (state.usableCategories.get(rule.categoryId) !== rule.kind) {
      found.push({ ruleId: rule.id, code: 'category_missing', message: CATEGORY_GONE_MESSAGE })
      return 0
    }
    let created = 0
    for (const date of dueDates(rule, todayDate)) {
      if (state.existing.has(occurrenceKey(rule.id, date))) continue
      try {
        const row = await repository.createRecurringOccurrence({
          kind: rule.kind,
          amountVnd: rule.amountVnd,
          categoryId: rule.categoryId,
          occurredOn: date,
          note: rule.note,
          createdBy: null,
          createdAt: state.nowIso,
          recurringRuleId: rule.id,
          recurringDate: date,
        })
        if (row) created += 1
      } catch (cause) {
        const failure = toDataError(cause)
        const isCategory =
          failure.code === 'category_missing' || failure.code === 'category_kind_mismatch'
        found.push({
          ruleId: rule.id,
          code: isCategory ? 'category_missing' : 'failed',
          message: isCategory ? CATEGORY_GONE_MESSAGE : failure.message,
        })
        return created
      }
    }
    return created
  }

  async function runOnce(): Promise<number> {
    if (!ledger.ready) return 0
    const repository = ledger.getRepository()
    const clock = ledger.getClock()
    const todayDate = today(clock)
    const rules = (await repository.listRecurringRules()).filter(
      (rule) => rule.active && rule.startOn <= todayDate,
    )
    const found: RuleIssue[] = []
    let created = 0
    const earliest = rules.reduce<IsoDate | null>(
      (min, rule) => (min === null || rule.startOn < min ? rule.startOn : min),
      null,
    )
    if (earliest !== null) {
      const usableCategories = new Map<Uuid, string>(
        (await repository.listCategories()).map((category) => [category.id, category.kind]),
      )
      const existing = await existingOccurrences(repository, earliest, todayDate)
      const state = { existing, usableCategories, nowIso: clock().toISOString() }
      for (const rule of rules) {
        created += await generateFor({ repository, rule, todayDate }, state, found)
      }
    }
    issues.value = found
    lastCreated.value = created
    if (created > 0) notice.value = `Đã tự thêm ${created} giao dịch định kỳ vào sổ.`
    return created
  }

  /**
   * Creates every missing occurrence of every active rule, from `startOn` up to today (local
   * date). Resolves with how many transactions were created. Single-flight: a call made while a
   * run is going is folded into one follow-up run. Resolves with 0 (and sets `error`) on failure.
   */
  function runDue(): Promise<number> {
    if (inflight) {
      isRerunQueued = true
      return inflight
    }
    isRunning.value = true
    inflight = (async () => {
      let total = 0
      try {
        do {
          isRerunQueued = false
          error.value = null
          total += await runOnce()
        } while (isRerunQueued)
      } catch (cause) {
        error.value = toDataError(cause).message
      } finally {
        isRunning.value = false
        inflight = null
      }
      return total
    })()
    return inflight
  }

  /**
   * How many transactions saving this rule would create right now: occurrences up to today that
   * do not exist yet (for an existing rule, those it already generated are not counted).
   */
  async function countMissing(
    draft: Pick<RecurrenceRule, 'frequency' | 'startOn' | 'endOn' | 'generateFrom'>,
    ruleId: Uuid | null = null,
  ): Promise<number> {
    try {
      const repository = ledger.getRepository()
      const todayDate = today(ledger.getClock())
      if (draft.startOn > todayDate) return 0
      const dates = dueDates({ ...draft, active: true }, todayDate)
      if (ruleId === null) return dates.length
      const existing = await existingOccurrences(repository, draft.startOn, todayDate)
      return dates.filter((date) => !existing.has(occurrenceKey(ruleId, date))).length
    } catch (cause) {
      if (cause instanceof DataError && cause.code === 'not_ready') return 0
      throw toDataError(cause)
    }
  }

  function dismissNotice(): void {
    notice.value = null
  }

  return {
    isRunning,
    issues,
    issueByRule,
    lastCreated,
    notice,
    error,
    runDue,
    countMissing,
    dismissNotice,
  }
})
