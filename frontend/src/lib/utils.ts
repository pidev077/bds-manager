import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import relativeTime from 'dayjs/plugin/relativeTime'

dayjs.extend(relativeTime)
dayjs.locale('vi')

export const formatDate = (date: string | null | undefined, fmt = 'DD/MM/YYYY'): string => {
  if (!date) return '--'
  return dayjs(date).format(fmt)
}

// Thời điểm đầy đủ tới từng giây — dùng cho mọi cột/ô thời gian (nhiều người cùng sửa, cần biết chính xác ai làm trước sau).
export const formatDateTime = (date: string | null | undefined): string => {
  if (!date) return '--'
  return dayjs(date).format('DD/MM/YYYY HH:mm:ss')
}

export const formatTime = (date: string | null | undefined): string => {
  if (!date) return '--'
  return dayjs(date).format('HH:mm:ss')
}

export const formatRelativeTime = (date: string): string => dayjs(date).fromNow()

export const formatCurrency = (value: number | null | undefined): string => {
  if (!value) return '--'
  if (value >= 1_000_000_000) return (value / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '') + ' tỷ'
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(0) + ' triệu'
  return value.toLocaleString('vi-VN') + ' đ'
}

// Như formatCurrency nhưng giữ đủ số lẻ (tới 4 số sau dấu với tỷ, 2 với triệu) — dùng khi so giá cũ/mới,
// để thay đổi nhỏ (VD 9.4934 → 9.4935 tỷ) không bị làm tròn thành 2 giá trông y hệt nhau.
export const formatMoneyPrecise = (value: number | string | null | undefined): string => {
  const v = Number(value) || 0
  if (!v) return '--'
  if (v >= 1_000_000_000) return `${Number((v / 1_000_000_000).toFixed(4))} tỷ`
  if (v >= 1_000_000) return `${Number((v / 1_000_000).toFixed(2))} triệu`
  return v.toLocaleString('vi-VN') + ' đ'
}

// % chênh lệch giá, hiện thêm số lẻ khi thay đổi rất nhỏ để không ra "+0%".
export const formatPctChange = (pct: number): string => {
  const digits = Math.abs(pct) < 0.1 ? 3 : 1
  return `${pct > 0 ? '+' : ''}${Number(pct.toFixed(digits))}%`
}

export const formatArea = (area: number | null | undefined): string => {
  if (!area) return '--'
  return area + ' m²'
}

export const formatNumber = (n: number | null | undefined): string => {
  if (n == null) return '0'
  return n.toLocaleString('vi-VN')
}

export const clsx = (...classes: (string | undefined | null | false)[]): string =>
  classes.filter(Boolean).join(' ')

export const getInitials = (name: string): string => {
  if (!name) return '?'
  return name.split(' ').map(w => w[0]).slice(-2).join('').toUpperCase()
}

export const getAvatarColor = (name: string): string => {
  const colors = ['bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-red-500', 'bg-orange-500', 'bg-teal-500', 'bg-pink-500', 'bg-indigo-500']
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return colors[Math.abs(hash) % colors.length]
}

export const debounce = <T extends (...args: unknown[]) => unknown>(fn: T, delay = 300) => {
  let t: ReturnType<typeof setTimeout>
  return (...args: Parameters<T>) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), delay)
  }
}

export const truncate = (str: string, len = 50): string =>
  str.length > len ? str.slice(0, len) + '...' : str
