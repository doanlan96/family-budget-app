/**
 * The CSV backup. UTF-8 with a BOM (so Excel reads Vietnamese), CRLF lines, every field quoted.
 * Free text that a spreadsheet would run as a formula gets a leading apostrophe.
 */
import type { IsoDate, Kind } from '../data/types'

export interface CsvTransaction {
  occurredOn: IsoDate
  kind: Kind
  category: string
  amountVnd: number
  note: string
  author: string
}

const BOM = '﻿'
const HEADER = ['Ngày', 'Loại', 'Danh mục', 'Số tiền', 'Ghi chú', 'Người nhập'] as const
const KIND_NAMES = { expense: 'Chi', income: 'Thu' } as const
/** `= + - @`, tab and line breaks, plus the full-width forms some spreadsheets also accept. */
const FORMULA_START = /^[=+\-@\t\r\n＝＋－＠]/

export function neutralizeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text
}

function toLine(fields: readonly string[]): string {
  return fields.map((field) => `"${field.replace(/"/g, '""')}"`).join(',')
}

/** The amount is the plain positive number of dong; the type column carries the sign. */
export function buildTransactionsCsv(rows: readonly CsvTransaction[]): string {
  const lines = rows.map((row) =>
    toLine([
      row.occurredOn,
      KIND_NAMES[row.kind],
      neutralizeFormula(row.category),
      String(row.amountVnd),
      neutralizeFormula(row.note),
      neutralizeFormula(row.author),
    ]),
  )
  return `${BOM}${[toLine(HEADER), ...lines].join('\r\n')}\r\n`
}
