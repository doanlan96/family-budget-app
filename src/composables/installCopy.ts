import type { IconName } from '@/components/icons'
import type { InstallPlatform } from './installPlatform'

export type InstallStep = { icon: IconName; title: string; text: string }

export type InstallCopy = {
  /** Subtitle of the row in Cài đặt. */
  rowHint: string
  sheetTitle: string
  steps: readonly InstallStep[]
}

const IOS: InstallCopy = {
  rowHint: 'Hướng dẫn cho Safari trên iPhone',
  sheetTitle: 'Cài Sổ Nhà vào iPhone',
  steps: [
    { icon: 'share', title: 'Chạm nút Chia sẻ', text: 'Ở thanh dưới của Safari.' },
    {
      icon: 'plusSquare',
      title: 'Chọn "Thêm vào Màn hình chính"',
      text: 'Kéo xuống trong danh sách nếu chưa thấy.',
    },
    { icon: 'check', title: 'Chạm Thêm', text: 'Sổ Nhà xuất hiện như một app trên iPhone.' },
  ],
}

const ANDROID: InstallCopy = {
  rowHint: 'Hướng dẫn cho Chrome trên Android',
  sheetTitle: 'Cài Sổ Nhà vào điện thoại',
  steps: [
    { icon: 'moreV', title: 'Chạm nút menu ⋮', text: 'Ở góc trên bên phải của Chrome.' },
    {
      icon: 'plusSquare',
      title: 'Chọn "Cài đặt ứng dụng"',
      text: 'Một số máy ghi là "Thêm vào Màn hình chính".',
    },
    { icon: 'check', title: 'Chạm Cài đặt', text: 'Sổ Nhà xuất hiện như một app trong máy.' },
  ],
}

const OTHER: InstallCopy = {
  rowHint: 'Hướng dẫn cài đặt trên trình duyệt',
  sheetTitle: 'Cài Sổ Nhà vào máy',
  steps: [
    { icon: 'moreV', title: 'Mở menu của trình duyệt', text: 'Thường là nút ⋮ hoặc nút Chia sẻ.' },
    {
      icon: 'plusSquare',
      title: 'Chọn "Cài đặt ứng dụng" hoặc "Thêm vào Màn hình chính"',
      text: 'Tên mục có thể khác tuỳ trình duyệt.',
    },
    { icon: 'check', title: 'Xác nhận', text: 'Sổ Nhà xuất hiện như một app trong máy.' },
  ],
}

export const INSTALLED_HINT = 'Đã cài đặt'
export const NATIVE_HINT = 'Cài đặt chỉ với một chạm'

export function installCopy(platform: InstallPlatform): InstallCopy {
  if (platform === 'ios') return IOS
  if (platform === 'android') return ANDROID
  return OTHER
}
