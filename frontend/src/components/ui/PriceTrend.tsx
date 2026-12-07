import { TrendingUp, TrendingDown } from 'lucide-react'
import { formatMoneyPrecise, formatPctChange, formatDateTime } from '@/lib/utils'

// Biến động giá so với lần đổi gần nhất: giá cũ gạch ngang + mũi tên lên (xanh) / xuống (đỏ) + % và
// số tiền chênh. Giá cũ = 0 (lần đầu mới nhập giá) thì không coi là biến động, không hiện gì.
export function priceDelta(current: number | null | undefined, prev: number | null | undefined) {
  const cur = Number(current) || 0
  const old = Number(prev) || 0
  if (!old || !cur || old === cur) return null
  const diff = cur - old
  return { up: diff > 0, diff, pct: (diff / old) * 100, old }
}


export default function PriceTrend({ current, prev, changedAt, changedBy, suffix = '' }: {
  current: number | null | undefined
  prev: number | null | undefined
  changedAt?: string | null
  changedBy?: string
  suffix?: string
}) {
  const d = priceDelta(current, prev)
  if (!d) return null
  const Icon = d.up ? TrendingUp : TrendingDown
  const color = d.up ? 'text-green-600' : 'text-red-600'
  const title = `Giá cũ ${formatMoneyPrecise(d.old)}${suffix} → ${formatMoneyPrecise(Number(current))}${suffix}`
    + ` (${d.up ? 'tăng' : 'giảm'} ${formatMoneyPrecise(Math.abs(d.diff))}, ${formatPctChange(d.pct)})`
    + (changedAt ? `\nĐổi lúc ${formatDateTime(changedAt)}${changedBy ? ` bởi ${changedBy}` : ''}` : '')
  return (
    <p className="flex items-center gap-1 whitespace-nowrap text-[11px]" title={title}>
      <span className="text-gray-400 line-through">{formatMoneyPrecise(d.old)}</span>
      <span className={`flex items-center gap-0.5 font-semibold ${color}`}>
        <Icon size={11} /> {formatPctChange(d.pct)}
      </span>
    </p>
  )
}
