import { describe, expect, it } from 'vitest'
import type { RecurringRule } from '@/data/types'
import {
  draftFromRule,
  ERROR_MESSAGES,
  earliestStart,
  emptyDraft,
  type RuleDraft,
  toRuleInput,
  validateDraft,
} from './ruleForm'

const TODAY = '2026-12-09'
const categories = [
  { id: 'food', kind: 'expense' as const },
  { id: 'salary', kind: 'income' as const },
]

function draft(overrides: Partial<RuleDraft> = {}): RuleDraft {
  return {
    ...emptyDraft({ kind: 'expense', todayDate: TODAY, categoryId: 'food' }),
    amountText: '8.500.000',
    ...overrides,
  }
}

function check(overrides: Partial<RuleDraft> = {}): ReturnType<typeof validateDraft> {
  return validateDraft(draft(overrides), { todayDate: TODAY, categories })
}

describe('validateDraft', () => {
  it('accepts a complete draft', () => {
    expect(check()).toEqual({})
  })

  it('requires a positive amount and explains each failure', () => {
    expect(check({ amountText: '' }).amount).toBe(ERROR_MESSAGES.amountMissing)
    expect(check({ amountText: '0' }).amount).toBe(ERROR_MESSAGES.amountMissing)
    expect(check({ amountText: '1,5' }).amount).toBe(ERROR_MESSAGES.amountInvalid)
    expect(check({ amountText: 'abc' }).amount).toBe(ERROR_MESSAGES.amountInvalid)
    expect(check({ amountText: '9999999999999' }).amount).toBe(ERROR_MESSAGES.amountTooLarge)
    expect(check({ amountText: '45000' }).amount).toBeUndefined()
  })

  it('requires a category of the same kind', () => {
    expect(check({ categoryId: null }).category).toBe(ERROR_MESSAGES.category)
    expect(check({ categoryId: 'unknown' }).category).toBe(ERROR_MESSAGES.category)
    expect(check({ kind: 'income', categoryId: 'food' }).category).toBe(ERROR_MESSAGES.category)
    expect(check({ kind: 'income', categoryId: 'salary' }).category).toBeUndefined()
  })

  it('checks the start date', () => {
    expect(check({ startOn: '' }).startOn).toBe(ERROR_MESSAGES.startMissing)
    expect(check({ startOn: '2026-02-30' }).startOn).toBe(ERROR_MESSAGES.startMissing)
    expect(check({ startOn: '2021-12-08' }).startOn).toBe(ERROR_MESSAGES.startTooOld)
    expect(check({ startOn: '2021-12-09' }).startOn).toBeUndefined()
    expect(check({ startOn: '2030-01-01' }).startOn).toBeUndefined()
  })

  it('checks the end date against the start date, same day allowed', () => {
    expect(check({ endOn: '' }).endOn).toBeUndefined()
    expect(check({ endOn: 'x' }).endOn).toBe(ERROR_MESSAGES.endInvalid)
    expect(check({ startOn: '2026-12-09', endOn: '2026-12-08' }).endOn).toBe(
      ERROR_MESSAGES.endBeforeStart,
    )
    expect(check({ startOn: '2026-12-09', endOn: '2026-12-09' }).endOn).toBeUndefined()
  })

  it('limits the note to 200 characters', () => {
    expect(check({ note: 'a'.repeat(200) }).note).toBeUndefined()
    expect(check({ note: 'a'.repeat(201) }).note).toBe(ERROR_MESSAGES.noteTooLong)
  })
})

describe('mapping', () => {
  it('earliestStart is five years back and survives Feb 29', () => {
    expect(earliestStart('2026-12-09')).toBe('2021-12-09')
    expect(earliestStart('2028-02-29')).toBe('2023-02-28')
  })

  it('toRuleInput parses the amount, trims the note and turns an empty end into null', () => {
    const input = toRuleInput(draft({ note: '  Tiền nhà ', endOn: '' }))
    expect(input).toMatchObject({
      amountVnd: 8_500_000,
      note: 'Tiền nhà',
      endOn: null,
      id: undefined,
      categoryId: 'food',
    })
  })

  it('round-trips an existing rule', () => {
    const rule: RecurringRule = {
      id: 'r1',
      kind: 'income',
      amountVnd: 20_000_000,
      categoryId: 'salary',
      note: 'Lương',
      frequency: 'monthly',
      startOn: '2026-01-05',
      endOn: '2026-12-05',
      active: false,
      createdBy: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    }
    expect(toRuleInput(draftFromRule(rule))).toEqual({
      id: 'r1',
      kind: 'income',
      amountVnd: 20_000_000,
      categoryId: 'salary',
      note: 'Lương',
      frequency: 'monthly',
      startOn: '2026-01-05',
      endOn: '2026-12-05',
      active: false,
    })
  })
})
