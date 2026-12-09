import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'

// Sửa nhanh 1 ô ngay trên bảng (không phải mở popup Sửa): bấm vào ô → hiện ô nhập, Enter/bấm ra ngoài
// để lưu, Esc để huỷ. Không đổi gì thì không gọi API.

const UNIT_MULTIPLIERS: Record<string, number> = {
  'tỷ': 1e9, ty: 1e9, t: 1e9,
  'triệu': 1e6, trieu: 1e6, tr: 1e6, m: 1e6,
  'nghìn': 1e3, nghin: 1e3, k: 1e3,
  'đ': 1, d: 1, vnd: 1, 'vnđ': 1,
}

// Cho gõ tiền kiểu sale hay gõ: "3.5 tỷ", "3,5ty", "850tr", "15 triệu", "3.500.000.000", hoặc chỉ "3.5"
// (không ghi đơn vị → hiểu theo defaultUnit: giá bán = tỷ, giá thuê = triệu). Trả null nếu không hiểu.
export function parseMoney(raw: string, defaultUnit: 'ty' | 'trieu'): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '')
  if (s === '') return 0
  const m = s.match(/^([\d.,]+)([^\d.,]+)?$/u)
  if (!m) return null
  const [, numPart, unit] = m
  if (unit && !(unit in UNIT_MULTIPLIERS)) return null

  const digitsOnly = numPart.replace(/[.,]/g, '')
  if (unit && UNIT_MULTIPLIERS[unit] === 1) return parseInt(digitsOnly, 10) || 0

  // "3.500.000.000" / "850.000.000" → số đầy đủ có dấu phân cách hàng nghìn
  if (!unit && /^\d{1,3}([.,]\d{3})+$/.test(numPart) && parseInt(digitsOnly, 10) >= 1_000_000) {
    return parseInt(digitsOnly, 10)
  }
  if ((numPart.match(/[.,]/g) || []).length > 1) return null
  const n = parseFloat(numPart.replace(',', '.'))
  if (isNaN(n)) return null
  if (unit) return Math.round(n * UNIT_MULTIPLIERS[unit])
  if (n >= 100_000) return Math.round(n) // đã là số đầy đủ (VNĐ)
  return Math.round(n * (defaultUnit === 'ty' ? 1e9 : 1e6))
}

// Giá hiện tại → chuỗi gọn để sửa (VD 12272400000 → "12.2724 tỷ"), giữ đủ chữ số để không làm tròn mất tiền.
export function moneyToInput(v: number | null | undefined): string {
  if (!v) return ''
  if (v >= 1e9) return `${Number((v / 1e9).toFixed(6))} tỷ`
  if (v >= 1e6) return `${Number((v / 1e6).toFixed(6))} triệu`
  return String(v)
}

function useClickEdit() {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  return { editing, setEditing, saving, setSaving }
}

function DisplayTrigger({ children, onOpen, title }: { children: ReactNode; onOpen: () => void; title: string }) {
  return (
    <div
      className="group relative rounded px-1 -mx-1 cursor-pointer hover:bg-amber-50 hover:ring-1 hover:ring-brand/50"
      title={title}
      onClick={e => { e.stopPropagation(); onOpen() }}
    >
      {children}
      {/* Nhãn "Cập nhật" hiện khi rê chuột — ý là cập nhật thông tin mới (giá, mô tả...), không phải "sửa lỗi" */}
      <span className="pointer-events-none absolute -top-2.5 right-0 z-10 hidden items-center gap-0.5 whitespace-nowrap rounded-full bg-brand px-1.5 py-px text-[9px] font-semibold leading-3 text-white shadow-sm group-hover:inline-flex">
        <RefreshCw size={8} strokeWidth={3} /> Cập nhật
      </span>
    </div>
  )
}

export function InlineMoney({ value, defaultUnit, display, onSave }: {
  value: number | null | undefined
  defaultUnit: 'ty' | 'trieu'
  display: ReactNode
  onSave: (v: number) => Promise<unknown>
}) {
  const { editing, setEditing, saving, setSaving } = useClickEdit()
  const [text, setText] = useState('')
  const initial = useRef('')
  const done = useRef(false)

  const open = () => { initial.current = moneyToInput(value); setText(initial.current); done.current = false; setEditing(true) }
  const parsed = parseMoney(text, defaultUnit)

  const commit = async () => {
    if (done.current) return
    if (text.trim() === initial.current.trim()) { done.current = true; setEditing(false); return }
    if (parsed === null) return // giữ ô mở, đang báo lỗi bên dưới
    done.current = true
    setSaving(true)
    try { await onSave(parsed); setEditing(false) } catch { done.current = false } finally { setSaving(false) }
  }

  if (!editing) return <DisplayTrigger onOpen={open} title="Bấm để cập nhật">{display}</DisplayTrigger>

  return (
    <div className="min-w-[120px]" onClick={e => e.stopPropagation()}>
      <input
        autoFocus
        className={`input !py-1 !px-2 text-xs ${parsed === null ? '!border-red-400' : ''}`}
        value={text}
        disabled={saving}
        placeholder={defaultUnit === 'ty' ? 'VD: 3.5 tỷ' : 'VD: 15 triệu'}
        onChange={e => setText(e.target.value)}
        onFocus={e => e.target.select()}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit() }
          if (e.key === 'Escape') { done.current = true; setEditing(false) }
        }}
      />
      <p className={`text-[10px] mt-0.5 ${parsed === null ? 'text-red-500' : 'text-gray-500'}`}>
        {saving ? 'Đang lưu...' : parsed === null ? 'Không hiểu số tiền' : parsed === 0 ? 'Để trống = xoá giá' : `= ${formatCurrency(parsed)}`}
      </p>
    </div>
  )
}

export function InlineText({ value, display, onSave, placeholder }: {
  value: string | null | undefined
  display: ReactNode
  onSave: (v: string) => Promise<unknown>
  placeholder?: string
}) {
  const { editing, setEditing, saving, setSaving } = useClickEdit()
  const [text, setText] = useState('')
  const done = useRef(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (editing && ref.current) { const el = ref.current; el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
  }, [editing])

  const open = () => { setText(value ?? ''); done.current = false; setEditing(true) }
  const commit = async () => {
    if (done.current) return
    done.current = true
    if (text === (value ?? '')) { setEditing(false); return }
    setSaving(true)
    try { await onSave(text); setEditing(false) } catch { done.current = false } finally { setSaving(false) }
  }

  if (!editing) return <DisplayTrigger onOpen={open} title={value ? `${value}\n\n(Bấm để cập nhật)` : 'Bấm để cập nhật'}>{display}</DisplayTrigger>

  return (
    <div className="w-64" onClick={e => e.stopPropagation()}>
      <textarea
        ref={ref}
        rows={4}
        className="input !py-1 !px-2 text-xs whitespace-pre-wrap"
        value={text}
        disabled={saving}
        placeholder={placeholder}
        onChange={e => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit() }
          if (e.key === 'Escape') { done.current = true; setEditing(false) }
        }}
      />
      <p className="text-[10px] mt-0.5 text-gray-500">{saving ? 'Đang lưu...' : 'Enter để lưu · Shift+Enter xuống dòng · Esc huỷ'}</p>
    </div>
  )
}

// Ô gõ 1 dòng (VD Tòa): Enter/bấm ra ngoài để lưu, Esc huỷ.
export function InlineInput({ value, display, onSave, placeholder }: {
  value: string | null | undefined
  display: ReactNode
  onSave: (v: string) => Promise<unknown>
  placeholder?: string
}) {
  const { editing, setEditing, saving, setSaving } = useClickEdit()
  const [text, setText] = useState('')
  const done = useRef(false)

  const open = () => { setText(value ?? ''); done.current = false; setEditing(true) }
  const commit = async () => {
    if (done.current) return
    done.current = true
    if (text.trim() === (value ?? '').trim()) { setEditing(false); return }
    setSaving(true)
    try { await onSave(text.trim()); setEditing(false) } catch { done.current = false } finally { setSaving(false) }
  }

  if (!editing) return <DisplayTrigger onOpen={open} title="Bấm để cập nhật">{display}</DisplayTrigger>

  return (
    <div className="min-w-[90px]" onClick={e => e.stopPropagation()}>
      <input
        autoFocus
        className="input !py-1 !px-2 text-xs"
        value={text}
        disabled={saving}
        placeholder={placeholder}
        onChange={e => setText(e.target.value)}
        onFocus={e => e.target.select()}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit() }
          if (e.key === 'Escape') { done.current = true; setEditing(false) }
        }}
      />
      {saving && <p className="text-[10px] mt-0.5 text-gray-500">Đang lưu...</p>}
    </div>
  )
}

// Ô chọn từ danh sách (Nội thất, Hướng, Phân loại, Phân khu, Đường): bấm vào ô → hiện sẵn danh sách,
// bấm 1 lựa chọn là lưu luôn. Dùng phím mũi tên để dò rồi Enter cũng được; Esc huỷ.
export function InlineSelect({ value, options, display, onSave, emptyLabel = '-- Không --' }: {
  value: string | null | undefined
  options: { value: string; label: string }[]
  display: ReactNode
  onSave: (v: string) => Promise<unknown>
  emptyLabel?: string
}) {
  const { editing, setEditing, saving, setSaving } = useClickEdit()
  const [sel, setSel] = useState('')
  const done = useRef(false)

  // Giá trị cũ không còn trong danh sách (VD đường đã bị xoá khỏi danh mục) vẫn hiện để không mất.
  const current = value ?? ''
  const allOptions = current && !options.some(o => o.value === current) ? [{ value: current, label: current }, ...options] : options
  const list = [{ value: '', label: emptyLabel }, ...allOptions]

  const open = () => { setSel(current); done.current = false; setEditing(true) }
  const commit = async (v: string) => {
    if (done.current) return
    done.current = true
    if (v === current) { setEditing(false); return }
    setSaving(true)
    try { await onSave(v); setEditing(false) } catch { done.current = false } finally { setSaving(false) }
  }

  if (!editing) return <DisplayTrigger onOpen={open} title="Bấm để cập nhật">{display}</DisplayTrigger>

  return (
    <div className="min-w-[130px]" onClick={e => e.stopPropagation()}>
      <select
        autoFocus
        size={Math.min(list.length, 7)}
        className="input !py-1 !px-1 text-xs"
        value={sel}
        disabled={saving}
        onChange={e => setSel(e.target.value)}
        onClick={e => { if ((e.target as HTMLElement).tagName === 'OPTION') commit(e.currentTarget.value) }}
        onBlur={() => commit(sel)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit(sel) }
          if (e.key === 'Escape') { done.current = true; setEditing(false) }
        }}
      >
        {list.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {saving && <p className="text-[10px] mt-0.5 text-gray-500">Đang lưu...</p>}
    </div>
  )
}
