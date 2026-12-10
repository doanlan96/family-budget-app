/** Client-side checks of the sign-up fields. The server has the last word. */
export const MIN_PASSWORD = 8

export interface NewAccount {
  displayName: string
  email: string
  password: string
}

export type NewAccountErrors = Partial<Record<keyof NewAccount, string>>

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(value.trim())
}

export function checkNewAccount(fields: NewAccount): NewAccountErrors {
  const errors: NewAccountErrors = {}
  if (!fields.displayName.trim()) errors.displayName = 'Nhập tên của bạn.'
  if (!isEmail(fields.email)) errors.email = 'Nhập email hợp lệ.'
  if (fields.password.length < MIN_PASSWORD) {
    errors.password = `Mật khẩu ít nhất ${MIN_PASSWORD} ký tự.`
  }
  return errors
}
