import { describe, expect, it } from 'vitest'
import {
  applyAmountKey,
  formatCompactVnd,
  formatSignedVnd,
  formatVnd,
  MAX_AMOUNT_VND,
  parseAmountInput,
} from './money'

describe('formatVnd', () => {
  it.each([
    [0, '0 ₫'],
    [999, '999 ₫'],
    [1000, '1.000 ₫'],
    [45000, '45.000 ₫'],
    [1_234_567, '1.234.567 ₫'],
    [25_000_000, '25.000.000 ₫'],
    [MAX_AMOUNT_VND, '999.999.999.999 ₫'],
    [Number.MAX_SAFE_INTEGER, '9.007.199.254.740.991 ₫'],
    [-45000, '−45.000 ₫'],
    [1234.6, '1.235 ₫'],
    [Number.NaN, '0 ₫'],
    [Number.POSITIVE_INFINITY, '0 ₫'],
  ])('formats %s', (input, expected) => {
    expect(formatVnd(input)).toBe(expected)
  })

  it('uses a no-break space so the symbol never wraps alone', () => {
    expect(formatVnd(45000)).toContain(' ')
    expect(formatVnd(45000)).not.toContain(' ')
  })
})

describe('formatSignedVnd', () => {
  it('uses the true minus for expense and plus for income', () => {
    expect(formatSignedVnd('expense', 45000)).toBe('−45.000 ₫')
    expect(formatSignedVnd('income', 45000)).toBe('+45.000 ₫')
    expect(formatSignedVnd('expense', 45000)).not.toContain('-')
  })

  it('takes the sign from the kind, not from the number', () => {
    expect(formatSignedVnd('expense', -45000)).toBe('−45.000 ₫')
    expect(formatSignedVnd('income', -45000)).toBe('+45.000 ₫')
  })

  it('has no sign for zero', () => {
    expect(formatSignedVnd('expense', 0)).toBe('0 ₫')
    expect(formatSignedVnd('income', 0)).toBe('0 ₫')
  })
})

describe('formatCompactVnd', () => {
  it.each([
    [0, '0'],
    [950, '950'],
    [1000, '1k'],
    [1500, '1,5k'],
    [45_500, '45,5k'],
    [450_000, '450k'],
    [999_900, '999,9k'],
    [999_949, '999,9k'],
    [999_950, '1tr'],
    [1_000_000, '1tr'],
    [1_500_000, '1,5tr'],
    [1_250_000, '1,3tr'],
    [25_000_000, '25tr'],
    [999_950_000, '1tỷ'],
    [1_000_000_000, '1tỷ'],
    [2_340_000_000, '2,3tỷ'],
    [-1_500_000, '−1,5tr'],
    [MAX_AMOUNT_VND, '1000tỷ'],
  ])('%s -> %s', (input, expected) => {
    expect(formatCompactVnd(input)).toBe(expected)
  })
})

describe('parseAmountInput', () => {
  it.each([
    ['45000', 45000],
    ['45.000', 45000],
    ['1,500,000', 1_500_000],
    ['1.500.000', 1_500_000],
    ['1 500 000', 1_500_000],
    ['1 500 000', 1_500_000],
    ['  45.000 ₫ ', 45000],
    ['45000đ', 45000],
    ['007', 7],
    ['1', 1],
    [String(MAX_AMOUNT_VND), MAX_AMOUNT_VND],
  ])('accepts %j', (input, expected) => {
    expect(parseAmountInput(input)).toBe(expected)
  })

  it.each([
    [''],
    ['   '],
    ['0'],
    ['000'],
    ['-5000'],
    ['−5000'],
    ['1,5'],
    ['1.5'],
    ['45000.50'],
    ['12.34'],
    ['1.50'],
    ['abc'],
    ['12k'],
    ['1e6'],
    ['1..000'],
    ['.000'],
    [String(MAX_AMOUNT_VND + 1)],
    ['99999999999999999999'],
  ])('rejects %j', (input) => {
    expect(parseAmountInput(input)).toBeNull()
  })
})

describe('applyAmountKey', () => {
  it('appends digits and the 000 key', () => {
    expect(applyAmountKey('', '4')).toBe('4')
    expect(applyAmountKey('45', '000')).toBe('45000')
  })

  it('ignores a leading zero and the 000 key on an empty field', () => {
    expect(applyAmountKey('', '0')).toBe('')
    expect(applyAmountKey('', '000')).toBe('')
  })

  it('stops at the maximum', () => {
    expect(applyAmountKey(String(MAX_AMOUNT_VND), '1')).toBe(String(MAX_AMOUNT_VND))
    expect(applyAmountKey('999999999', '000')).toBe('999999999000')
  })

  it('removes and clears', () => {
    expect(applyAmountKey('450', 'backspace')).toBe('45')
    expect(applyAmountKey('', 'backspace')).toBe('')
    expect(applyAmountKey('450', 'clear')).toBe('')
  })
})
