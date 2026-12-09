// So sánh 2 bản văn bản theo TỪNG CÂU (không xen kẽ từng chữ cho đỡ rối):
// câu bị xoá hiện nguyên câu gạch đỏ, câu thêm mới hiện nguyên câu nền xanh, câu giữ nguyên để thường.
type Part = { type: 'same' | 'add' | 'del'; text: string }

// Tách câu: sau dấu . ! ? … (kèm khoảng trắng) hoặc xuống dòng. Bỏ khoảng trắng thừa để so cho đúng.
const splitSentences = (s: string): string[] =>
  s.split(/(?<=[.!?…])\s+|\n+/).map(t => t.trim()).filter(t => t !== '')

export function diffSentences(oldText: string, newText: string): Part[] {
  const a = splitSentences(oldText)
  const b = splitSentences(newText)
  // Bảng LCS (dãy câu chung dài nhất) tính từ cuối lên.
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  // Trong mỗi đoạn thay đổi: gom hết câu xoá lên trước, câu mới xuống sau — không đan xen.
  const parts: Part[] = []
  let dels: string[] = [], adds: string[] = []
  const flush = () => {
    dels.forEach(t => parts.push({ type: 'del', text: t }))
    adds.forEach(t => parts.push({ type: 'add', text: t }))
    dels = []; adds = []
  }
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { flush(); parts.push({ type: 'same', text: a[i] }); i++; j++ }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) dels.push(a[i++])
    else adds.push(b[j++])
  }
  while (i < a.length) dels.push(a[i++])
  while (j < b.length) adds.push(b[j++])
  flush()
  return parts
}

export default function TextDiff({ oldText, newText, className = '' }: { oldText: string; newText: string; className?: string }) {
  const parts = diffSentences(oldText || '', newText || '')
  if (!parts.length) return <p className={`text-gray-400 ${className}`}>(trống)</p>
  return (
    <div className={`space-y-1 break-words text-gray-700 ${className}`}>
      {parts.map((p, k) =>
        p.type === 'same' ? (
          <p key={k} className="pl-6 text-gray-500">{p.text}</p>
        ) : p.type === 'del' ? (
          <p key={k} className="flex gap-2 rounded bg-red-50 px-1.5 py-0.5">
            <span className="w-4 shrink-0 text-center font-bold text-red-500">−</span>
            <del className="text-red-600 decoration-red-400">{p.text}</del>
          </p>
        ) : (
          <p key={k} className="flex gap-2 rounded bg-green-50 px-1.5 py-0.5">
            <span className="w-4 shrink-0 text-center font-bold text-green-600">+</span>
            <span className="text-green-800">{p.text}</span>
          </p>
        )
      )}
    </div>
  )
}
