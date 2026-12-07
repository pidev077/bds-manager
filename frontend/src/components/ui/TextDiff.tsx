// So sánh 2 bản văn bản theo từng từ: phần bị xoá gạch đỏ, phần thêm tô xanh, phần giữ nguyên để thường —
// nhìn vào là thấy ngay người sửa đã đổi chỗ nào, không phải tự dò 2 đoạn dài.
type Part = { type: 'same' | 'add' | 'del'; text: string }

// Tách cả dấu câu thành token riêng để "bản." → "bản.123" chỉ tô đúng phần "123" thêm vào.
const tokenize = (s: string) => s.split(/(\s+|[,.;:!?()/-])/).filter(t => t !== '')

export function diffWords(oldText: string, newText: string): Part[] {
  const a = tokenize(oldText)
  const b = tokenize(newText)
  // Văn bản quá dài → bỏ qua so từng từ (tránh treo trình duyệt), chỉ hiện bản cũ bị xoá / bản mới thêm.
  if (a.length * b.length > 400_000) return [{ type: 'del', text: oldText }, { type: 'add', text: newText }]

  // Bảng LCS (dãy con chung dài nhất) tính từ cuối lên.
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const parts: Part[] = []
  const push = (type: Part['type'], text: string) => {
    const last = parts[parts.length - 1]
    if (last && last.type === type) last.text += text
    else parts.push({ type, text })
  }
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('same', a[i]); i++; j++ }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { push('del', a[i]); i++ }
    else { push('add', b[j]); j++ }
  }
  while (i < a.length) push('del', a[i++])
  while (j < b.length) push('add', b[j++])
  return parts
}

export default function TextDiff({ oldText, newText, className = '' }: { oldText: string; newText: string; className?: string }) {
  const parts = diffWords(oldText || '', newText || '')
  return (
    <p className={`whitespace-pre-wrap break-words text-gray-700 ${className}`}>
      {parts.map((p, k) =>
        p.type === 'same' ? <span key={k}>{p.text}</span>
          : p.type === 'del' ? <del key={k} className="bg-red-50 text-red-600 decoration-red-400">{p.text}</del>
          : <ins key={k} className="bg-green-100 text-green-800 no-underline rounded-sm">{p.text}</ins>
      )}
      {!oldText && !newText && <span className="text-gray-400">(trống)</span>}
    </p>
  )
}
