import { DataError, type DataErrorCode, toDataError } from '@/data/errors'

/**
 * What the person sees for a failed save. The data layer's own messages are Vietnamese and safe,
 * but a few read better in the context of a form, so those are reworded here.
 */
const FORM_MESSAGES: Partial<Record<DataErrorCode, string>> = {
  invalid_amount: 'Nhập số tiền lớn hơn 0.',
  category_missing: 'Danh mục này không còn nữa. Hãy chọn danh mục khác.',
  category_kind_mismatch: 'Danh mục không khớp loại thu hoặc chi. Hãy chọn lại.',
  not_found: 'Không tìm thấy giao dịch này. Có thể nó đã bị xoá.',
  storage_failed: 'Chưa lưu được trên máy này. Thử lại nhé.',
}

export interface FormProblem {
  code: DataErrorCode
  /** The field the problem is about, when the data layer says so. */
  field: string | undefined
  message: string
}

export function describeError(cause: unknown): FormProblem {
  const error = cause instanceof DataError ? cause : toDataError(cause)
  return {
    code: error.code,
    field: error.field,
    message: FORM_MESSAGES[error.code] ?? error.message,
  }
}
