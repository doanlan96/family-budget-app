/** Vietnamese for the account and sync failures. */
import { isRemoteError, RemoteError, type RemoteErrorCode } from '@/data/remote/types'

const REMOTE_MESSAGES: Record<RemoteErrorCode, string> = {
  offline: 'Không có mạng. Kiểm tra kết nối rồi thử lại.',
  jwt_expired: 'Phiên đăng nhập đã hết. Đăng nhập lại để đồng bộ.',
  not_authenticated: 'Phiên đăng nhập đã hết. Đăng nhập lại để đồng bộ.',
  rls_violation: 'Tài khoản này không có quyền với sổ này.',
  invalid_credentials: 'Email hoặc mật khẩu chưa đúng. Kiểm tra lại rồi thử nhé.',
  email_not_confirmed: 'Email chưa được xác nhận. Mở link trong email rồi đăng nhập lại.',
  signup_disabled: 'Đăng ký tài khoản mới đang tắt. Hãy dùng tài khoản đã có.',
  user_exists: 'Email này đã có tài khoản. Hãy đăng nhập.',
  weak_password: 'Mật khẩu quá yếu. Chọn mật khẩu dài hơn.',
  invalid_email: 'Email chưa đúng định dạng.',
  rate_limited: 'Bạn thử hơi nhiều lần. Chờ một lát rồi thử lại.',
  unique_violation: 'Dữ liệu bị trùng. Thử lại nhé.',
  deadlock: 'Máy chủ đang bận. Thử lại nhé.',
  foreign_key: 'Một khoản đang trỏ tới danh mục không còn trên máy chủ.',
  server_error: 'Máy chủ đang gặp trục trặc. Thử lại sau ít phút.',
  already_in_household: 'Tài khoản này đã ở trong một sổ khác.',
  not_in_household: 'Tài khoản này chưa có sổ chung.',
  invalid_name: 'Tên sổ phải có từ 1 đến 60 ký tự.',
  invalid_invite: 'Mã mời không đúng.',
  invite_used: 'Link mời này đã được dùng.',
  invite_expired: 'Link mời đã hết hạn.',
  household_full: 'Sổ đã đủ hai người.',
  account_mismatch:
    'Máy này đang giữ sổ của một tài khoản khác. Đăng nhập đúng tài khoản đó, hoặc vào Cài đặt để xoá dữ liệu trên máy này.',
  unknown: 'Có lỗi xảy ra. Thử lại nhé.',
}

export function toRemoteError(cause: unknown): RemoteError {
  return isRemoteError(cause) ? cause : new RemoteError('fatal', 'unknown', { cause })
}

export function remoteMessage(code: RemoteErrorCode): string {
  return REMOTE_MESSAGES[code]
}
