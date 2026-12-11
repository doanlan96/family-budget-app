/**
 * Typed errors of the data layer. The UI switches on `code`; `message` is Vietnamese and safe to
 * show to the user as is.
 */
export const DATA_ERROR_MESSAGES = {
  invalid_amount: 'Số tiền phải là số nguyên lớn hơn 0.',
  note_too_long: 'Ghi chú tối đa 200 ký tự.',
  category_missing: 'Không tìm thấy danh mục.',
  category_kind_mismatch: 'Danh mục không khớp loại thu hoặc chi.',
  not_found: 'Không tìm thấy mục này.',
  duplicate_budget: 'Danh mục này đã có ngân sách.',
  duplicate_id: 'Mã bị trùng.',
  duplicate_occurrence: 'Khoản định kỳ này đã được tạo.',
  invalid_date: 'Ngày không hợp lệ.',
  invalid_name: 'Tên phải có từ 1 đến 40 ký tự.',
  invalid_icon: 'Biểu tượng không hợp lệ.',
  invalid_color: 'Màu không hợp lệ.',
  invalid_kind: 'Loại phải là thu hoặc chi.',
  kind_immutable: 'Không thể đổi loại của danh mục.',
  invalid_frequency: 'Tần suất không hợp lệ.',
  invalid_range: 'Ngày kết thúc phải sau ngày bắt đầu.',
  invalid_recurrence: 'Thông tin định kỳ không hợp lệ.',
  invalid_row: 'Dữ liệu không hợp lệ.',
  invalid_opening: 'Số tiền đầu kỳ phải là số nguyên từ 0 trở lên.',
  goal_missing: 'Không tìm thấy mục tiêu.',
  insufficient_balance: 'Số dư của mục tiêu không đủ.',
  not_ready: 'Dữ liệu chưa sẵn sàng.',
  storage_failed: 'Không lưu được dữ liệu trên thiết bị.',
} as const

export type DataErrorCode = keyof typeof DATA_ERROR_MESSAGES

export class DataError extends Error {
  readonly code: DataErrorCode
  /** The input field the error is about, when there is one (for inline form errors). */
  readonly field: string | undefined

  constructor(code: DataErrorCode, options: { field?: string; cause?: unknown } = {}) {
    super(DATA_ERROR_MESSAGES[code], { cause: options.cause })
    this.name = 'DataError'
    this.code = code
    this.field = options.field
  }
}

/** Anything thrown below the data layer (quota, aborted transaction...) becomes `storage_failed`. */
export function toDataError(error: unknown): DataError {
  if (error instanceof DataError) return error
  return new DataError('storage_failed', { cause: error })
}
