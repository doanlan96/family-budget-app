import { describe, expect, it } from 'vitest'
import { buildTransactionsCsv, type CsvTransaction, neutralizeFormula } from './csv'

const ROW: CsvTransaction = {
  occurredOn: '2026-12-09',
  kind: 'expense',
  category: 'Ăn uống',
  amountVnd: 45_000,
  note: 'phở',
  author: 'Minh',
}

describe('buildTransactionsCsv', () => {
  it('starts with a BOM and writes quoted fields on CRLF lines', () => {
    const csv = buildTransactionsCsv([ROW, { ...ROW, kind: 'income', note: '' }])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1).split('\r\n')).toEqual([
      '"Ngày","Loại","Danh mục","Số tiền","Ghi chú","Người nhập"',
      '"2026-12-09","Chi","Ăn uống","45000","phở","Minh"',
      '"2026-12-09","Thu","Ăn uống","45000","","Minh"',
      '',
    ])
  })

  it('doubles quotes and keeps commas and line breaks inside the field', () => {
    const csv = buildTransactionsCsv([{ ...ROW, note: 'a "b", c\nd' }])
    expect(csv).toContain('"a ""b"", c\nd"')
  })

  it('neutralises formulas in every text column', () => {
    const csv = buildTransactionsCsv([
      { ...ROW, category: '=1+1', note: '@SUM(A1)', author: '+84' },
    ])
    expect(csv).toContain(`"'=1+1","45000","'@SUM(A1)","'+84"`)
  })

  it.each(['=x', '+x', '-x', '@x', '\tx', '\rx', '\nx', '＝x'])('prefixes %j', (text) => {
    expect(neutralizeFormula(text)).toBe(`'${text}`)
  })

  it('leaves ordinary text alone', () => {
    expect(neutralizeFormula('tiền nhà = 5tr')).toBe('tiền nhà = 5tr')
  })
})
