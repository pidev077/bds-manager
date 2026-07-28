import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { activityApi, usersApi } from '@/lib/api'
import { formatDate, formatTime, getAvatarColor, getInitials } from '@/lib/utils'
import type { ActivityLog as ActivityLogType } from '@/types'
import LoadingState from '@/components/ui/LoadingState'
import EmptyState from '@/components/ui/EmptyState'
import Pagination from '@/components/ui/Pagination'

const OBJECT_TYPES = ['', 'property', 'property_owner', 'customer', 'need', 'appointment', 'deposit', 'transaction', 'user']
const OBJECT_LABELS: Record<string, string> = {
  '': 'Tất cả', property: 'Nhà bán', property_owner: 'Chủ nhà', customer: 'Khách hàng', need: 'Nhu cầu',
  appointment: 'Lịch hẹn', deposit: 'Cọc thiện chí', transaction: 'Giao dịch', user: 'Người dùng',
}

// Nhãn tiếng Việt cho các field hay đổi nhất trên nhiều module — field lạ không có trong danh sách
// vẫn hiện được (chuyển "_" thành khoảng trắng) chứ không bị ẩn đi.
const FIELD_LABELS: Record<string, string> = {
  title: 'Tiêu đề', full_name: 'Họ tên', name: 'Tên', phone: 'Số điện thoại', email: 'Email',
  status: 'Trạng thái', contact_status: 'Trạng thái liên hệ', classification: 'Phân loại',
  activity_status: 'Trạng thái hoạt động', buy_status: 'Trạng thái mua', processing_status: 'Trạng thái xử lý',
  price: 'Giá bán', price_rent: 'Giá thuê', price_per_sqm: 'Giá/m²', value: 'Giá trị', commission: 'Hoa hồng',
  total_amount: 'Tổng tiền', booking_count: 'Số lượng booking', area_gross: 'Diện tích (tim tường)',
  area_net: 'Diện tích (thông thủy)', bedrooms: 'Số phòng ngủ', bathrooms: 'Số toilet', direction: 'Hướng cửa',
  balcony_direction: 'Hướng ban công', standard: 'Nội thất', tag: 'Phân loại', legal_status: 'Pháp lý',
  project_name: 'Dự án', project: 'Dự án', block: 'Tòa', zone: 'Phân khu', road: 'Đường', floor: 'Tầng',
  unit_number: 'Mã căn', listing_type: 'Hình thức', property_type: 'Loại BĐS', view_type: 'View',
  assigned_to: 'Nhân viên phụ trách', notes: 'Ghi chú', description: 'Mô tả', owner_name: 'Tên chủ nhà',
  owner_phone: 'SĐT chủ nhà', selling_price: 'Giá chủ nhà đưa', commission_rate: 'Tỷ lệ hoa hồng',
  stage: 'Giai đoạn', campaign: 'Chiến dịch', booking_status: 'Trạng thái booking',
}
const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key.replace(/_/g, ' ')

const formatDiffValue = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '(trống)'
  return String(v)
}

export default function ActivityLog() {
  const [page, setPage] = useState(1)
  const [userId, setUserId] = useState('')
  const [objectType, setObjectType] = useState('')
  const [objectId, setObjectId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const params: Record<string, unknown> = {
    page, per_page: 20,
    user_id: userId || undefined,
    object_type: objectType || undefined,
    object_id: objectId || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  }

  const { data, isLoading } = useQuery({
    queryKey: ['activity', params],
    queryFn: () => activityApi.list(params),
  })

  const { data: usersData } = useQuery({
    queryKey: ['users-select'],
    queryFn: () => usersApi.list(),
  })

  const logs: ActivityLogType[] = data?.data ?? []
  const total = parseInt(data?.headers?.['x-wp-total'] ?? '0')
  const totalPages = parseInt(data?.headers?.['x-wp-totalpages'] ?? '1')
  const users = usersData?.data ?? []

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nhật ký hoạt động</h1>
          <p className="text-xs text-gray-400 mt-1">Theo dõi tất cả thao tác của nhân viên trên hệ thống</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select className="input w-44" value={userId} onChange={e => { setUserId(e.target.value); setPage(1) }}>
          <option value="">-- Tất cả nhân viên --</option>
          {users.map((u: { id: number; display_name: string }) => <option key={u.id} value={u.id}>{u.display_name}</option>)}
        </select>
        <select className="input w-40" value={objectType} onChange={e => { setObjectType(e.target.value); setPage(1) }}>
          {OBJECT_TYPES.map(t => <option key={t} value={t}>{OBJECT_LABELS[t]}</option>)}
        </select>
        <input
          className="input w-28" type="number" placeholder="ID bản ghi" value={objectId}
          onChange={e => { setObjectId(e.target.value); setPage(1) }}
          title="Lọc theo đúng 1 bản ghi (VD nhập ID căn nhà để xem lịch sử cập nhật của riêng căn đó)"
        />
        <div className="flex items-center gap-2">
          <input className="input w-36" type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1) }} placeholder="Từ ngày" />
          <span className="text-gray-400">→</span>
          <input className="input w-36" type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1) }} />
        </div>
        {(userId || objectType || objectId || dateFrom || dateTo) && (
          <button className="btn-ghost text-xs" onClick={() => { setUserId(''); setObjectType(''); setObjectId(''); setDateFrom(''); setDateTo(''); setPage(1) }}>
            Xóa bộ lọc
          </button>
        )}
      </div>

      <div className="bds-card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <span className="text-sm font-medium text-gray-700">Tổng: <strong>{total}</strong> bản ghi</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                {['Nhân viên', 'Hành động', 'Đối tượng', 'Mô tả', 'Địa chỉ IP', 'Thời gian', ''].map(h => (
                  <th key={h} className="table-header">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7}><LoadingState /></td></tr>
              ) : logs.length === 0 ? (
                <tr><td colSpan={7}><EmptyState message="Không có nhật ký" /></td></tr>
              ) : logs.map(log => {
                const changes = log.metadata?.changes
                const changeCount = changes ? Object.keys(changes).length : 0
                const isExpanded = expandedId === log.id
                return (
                <Fragment key={log.id}>
                  <tr className="table-row">
                    <td className="table-cell">
                      <div className="flex items-center gap-2">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold ${getAvatarColor(log.user_name ?? '')}`}>
                          {getInitials(log.user_name ?? '?')}
                        </div>
                        <span className="font-medium text-gray-700">{log.user_name}</span>
                      </div>
                    </td>
                    <td className="table-cell">
                      <span className={`badge ${
                        log.action.startsWith('create') ? 'badge-green' :
                        log.action.startsWith('update') ? 'badge-blue' :
                        log.action.startsWith('delete') ? 'badge-red' :
                        log.action.startsWith('view') ? 'badge-gray' : 'badge-purple'
                      }`}>
                        {log.action_label || log.action}
                      </span>
                    </td>
                    <td className="table-cell text-gray-500">
                      {log.object_type ? (
                        <span>{OBJECT_LABELS[log.object_type] || log.object_type} {log.object_id ? `#${log.object_id}` : ''}</span>
                      ) : '--'}
                    </td>
                    <td className="table-cell text-gray-600 max-w-xs truncate" title={log.description}>
                      {log.description || '--'}
                    </td>
                    <td className="table-cell font-mono text-xs text-gray-400">{log.ip_address}</td>
                    <td className="table-cell text-gray-400 whitespace-nowrap">
                      {formatDate(log.created_at)} <span className="font-mono">{formatTime(log.created_at)}</span>
                    </td>
                    <td className="table-cell">
                      {changeCount > 0 && (
                        <button
                          className="flex items-center gap-1 text-xs text-brand hover:underline whitespace-nowrap"
                          onClick={() => setExpandedId(isExpanded ? null : log.id)}
                        >
                          {changeCount} thay đổi {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}
                    </td>
                  </tr>
                  {isExpanded && changes && (
                    <tr>
                      <td colSpan={7} className="bg-gray-50 px-4 py-3">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-gray-400">
                              <th className="text-left font-medium pb-1 pr-4">Trường</th>
                              <th className="text-left font-medium pb-1 pr-4">Giá trị cũ</th>
                              <th className="text-left font-medium pb-1">Giá trị mới</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(changes).map(([field, { old: oldVal, new: newVal }]) => (
                              <tr key={field}>
                                <td className="py-0.5 pr-4 text-gray-500 capitalize">{fieldLabel(field)}</td>
                                <td className="py-0.5 pr-4 text-red-500 line-through decoration-red-300">{formatDiffValue(oldVal)}</td>
                                <td className="py-0.5 text-green-600 font-medium">{formatDiffValue(newVal)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={total} perPage={20} onChange={setPage} />
      </div>
    </div>
  )
}
