/**
 * Pure helpers of the rule form: the draft shape, validation and the mapping to what the ledger
 * store saves. No Vue here, so every message and edge case is unit-tested without a DOM.
 */
import type { Category, Frequency, IsoDate, Kind, RecurringRule, Uuid } from '@/data/types'
import { MAX_NOTE_LENGTH } from '@/data/validation'
import { addDays, compareIso, isIsoDate, parseIsoDate } from '@/domain/dates'
import { MAX_AMOUNT_VND, parseAmountInput } from '@/domain/money'
import type { RuleInput } from '@/stores/ledgerTypes'

/** A start date further back than this is almost certainly a typo (year 2002 instead of 2022). */
export const MAX_BACKFILL_YEARS = 5

export interface RuleDraft {
  /** `null` while creating. */
  id: Uuid | null
  kind: Kind
  /** What the person typed (digits, maybe grouped). */
  amountText: string
  categoryId: Uuid | null
  note: string
  frequency: Frequency
  startOn: IsoDate
  /** '' = no end date. */
  endOn: string
  active: boolean
}

export type DraftField = 'amount' | 'category' | 'startOn' | 'endOn' | 'note'
export type DraftErrors = Partial<Record<DraftField, string>>

export const ERROR_MESSAGES = {
  amountMissing: 'Nhập số tiền lớn hơn 0.',
  amountInvalid: 'Số tiền chỉ gồm chữ số, ví dụ 8.500.000.',
  amountTooLarge: 'Số tiền quá lớn.',
  category: 'Chọn một danh mục.',
  startMissing: 'Chọn ngày bắt đầu.',
  startTooOld: `Ngày bắt đầu không được quá ${MAX_BACKFILL_YEARS} năm trước.`,
  endInvalid: 'Ngày kết thúc không hợp lệ.',
  endBeforeStart: 'Ngày kết thúc phải cùng ngày hoặc sau ngày bắt đầu.',
  noteTooLong: `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`,
} as const

/** `8500000` -> `8.500.000` (digits only in, grouped text out). */
export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export function emptyDraft(options: {
  kind: Kind
  todayDate: IsoDate
  categoryId: Uuid | null
}): RuleDraft {
  return {
    id: null,
    kind: options.kind,
    amountText: '',
    categoryId: options.categoryId,
    note: '',
    frequency: 'monthly',
    startOn: options.todayDate,
    endOn: '',
    active: true,
  }
}

export function draftFromRule(rule: RecurringRule): RuleDraft {
  return {
    id: rule.id,
    kind: rule.kind,
    amountText: groupDigits(String(rule.amountVnd)),
    categoryId: rule.categoryId,
    note: rule.note,
    frequency: rule.frequency,
    startOn: rule.startOn,
    endOn: rule.endOn ?? '',
    active: rule.active,
  }
}

/** The earliest start date the form accepts: `MAX_BACKFILL_YEARS` before today (same day). */
export function earliestStart(todayDate: IsoDate): IsoDate {
  const parts = parseIsoDate(todayDate)
  if (!parts) return todayDate
  const year = String(parts.year - MAX_BACKFILL_YEARS).padStart(4, '0')
  const day = parts.month === 2 && parts.day === 29 ? 28 : parts.day
  return `${year}-${String(parts.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function amountError(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return ERROR_MESSAGES.amountMissing
  if (parseAmountInput(trimmed) !== null) return null
  const digits = trimmed.replace(/[.,\s]/g, '')
  if (!/^\d+$/.test(digits)) return ERROR_MESSAGES.amountInvalid
  if (Number(digits) === 0) return ERROR_MESSAGES.amountMissing
  return Number(digits) > MAX_AMOUNT_VND
    ? ERROR_MESSAGES.amountTooLarge
    : ERROR_MESSAGES.amountInvalid
}

function startError(draft: RuleDraft, todayDate: IsoDate): string | null {
  if (!isIsoDate(draft.startOn)) return ERROR_MESSAGES.startMissing
  return compareIso(draft.startOn, earliestStart(todayDate)) < 0 ? ERROR_MESSAGES.startTooOld : null
}

function endError(draft: RuleDraft): string | null {
  if (draft.endOn === '') return null
  if (!isIsoDate(draft.endOn)) return ERROR_MESSAGES.endInvalid
  if (isIsoDate(draft.startOn) && compareIso(draft.endOn, draft.startOn) < 0) {
    return ERROR_MESSAGES.endBeforeStart
  }
  return null
}

/**
 * All problems of a draft, keyed by field (empty object = valid). `categories` are the ones the
 * draft may point at (its kind, not deleted).
 */
export function validateDraft(
  draft: RuleDraft,
  context: { todayDate: IsoDate; categories: readonly Pick<Category, 'id' | 'kind'>[] },
): DraftErrors {
  const errors: DraftErrors = {}
  const amount = amountError(draft.amountText)
  if (amount) errors.amount = amount
  const hasCategory = context.categories.some(
    (category) => category.id === draft.categoryId && category.kind === draft.kind,
  )
  if (!hasCategory) errors.category = ERROR_MESSAGES.category
  const start = startError(draft, context.todayDate)
  if (start) errors.startOn = start
  const end = endError(draft)
  if (end) errors.endOn = end
  if (draft.note.length > MAX_NOTE_LENGTH) errors.note = ERROR_MESSAGES.noteTooLong
  return errors
}

/** The draft as the ledger store wants it. Call only when `validateDraft` found nothing. */
export function toRuleInput(draft: RuleDraft): RuleInput {
  return {
    id: draft.id ?? undefined,
    kind: draft.kind,
    amountVnd: parseAmountInput(draft.amountText) ?? 0,
    categoryId: draft.categoryId ?? '',
    note: draft.note.trim(),
    frequency: draft.frequency,
    startOn: draft.startOn,
    endOn: draft.endOn === '' ? null : draft.endOn,
    active: draft.active,
  }
}

/** Dates the form previews: from today on (today included, it is generated on save). */
export function previewAfter(todayDate: IsoDate): IsoDate {
  return addDays(todayDate, -1)
}
