import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, SlidersHorizontal, Phone, History, Trash2 } from 'lucide-react'
import { customersApi, careLogsApi, usersApi } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { formatDate, formatDateTime, getInitials, getAvatarColor } from '@/lib/utils'
import type { Customer, CareLog, User } from '@/types'
import {
  CARE_LOG_TYPE_LABELS,
  LEAD_CLASSIFICATION_LABELS, LEAD_CLASSIFICATION_COLORS,
  CUSTOMER_DEMAND_TYPE_LABELS, CUSTOMER_TYPE_LABELS,
  CUSTOMER_DEAL_STATUS_LABELS, CUSTOMER_DEAL_STATUS_COLORS,
  PROPERTY_TYPE_OPTIONS, DIRECTION_OPTIONS,
} from '@/types'
import EmptyState from '@/components/ui/EmptyState'
import LoadingState from '@/components/ui/LoadingState'
import Pagination from '@/components/ui/Pagination'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import Drawer from '@/components/ui/Drawer'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

const TABS = [
  { label: 'Tất cả', value: 'all' },
  { label: 'Chưa kết nối', value: 'not_connected' },
  { label: 'Đã kết nối', value: 'connected' },
  { label: 'Người giới thiệu', value: 'referrer' },
]

const SOURCES = ['Facebook', 'Zalo', 'Website', 'Giới thiệu', 'Sự kiện', 'Telemarketing', 'idp-form-submission', 'Khác']

// "Tài chính" ở form khách hàng là các mốc tiền cụ thể chứ không phải hình thức thanh toán (khác
// NEED_FINANCE_TYPE_LABELS dùng cho Nhu cầu mua) — mốc đổi theo Nhu cầu: mua tính theo tỷ (khoản lớn,
// trả 1 lần/vay mua), thuê tính theo triệu/tháng (chi phí định kỳ) nên 2 thang hoàn toàn khác nhau.
const CUSTOMER_FINANCE_BUY_LABELS: Record<string, string> = {
  under_1b: 'Dưới 1 tỷ',
  from_1_3b: '1 - 3 tỷ',
  from_3_5b: '3 - 5 tỷ',
  from_5_7b: '5 - 7 tỷ',
  from_7_10b: '7 - 10 tỷ',
  from_10_15b: '10 - 15 tỷ',
  from_15_20b: '15 - 20 tỷ',
  over_20b: 'Trên 20 tỷ',
}
const CUSTOMER_FINANCE_RENT_LABELS: Record<string, string> = {
  under_5m: 'Dưới 5 triệu/tháng',
  from_5_10m: '5 - 10 triệu/tháng',
  from_10_15m: '10 - 15 triệu/tháng',
  from_15_20m: '15 - 20 triệu/tháng',
  from_20_30m: '20 - 30 triệu/tháng',
  over_30m: 'Trên 30 triệu/tháng',
}
// Gộp cả 2 thang mua/thuê làm tùy chọn lọc — 1 khách có thể đang mua HOẶC thuê nên khi lọc cần thấy
// được hết, không giới hạn theo thang nào (khác form thêm mới, nơi luôn chỉ hiện đúng 1 thang).
const CUSTOMER_FINANCE_ALL_LABELS: Record<string, string> = { ...CUSTOMER_FINANCE_BUY_LABELS, ...CUSTOMER_FINANCE_RENT_LABELS }

// Các tiêu chí "lọc sâu" chưa có ô lọc riêng ở đầu trang — gom vào sidebar Bộ lọc nâng cao, giống hệt
// Kho sản phẩm: mỗi tiêu chí cho check nhiều giá trị cùng lúc.
type AdvFilterField = 'classification' | 'demand_type' | 'customer_type' | 'finance_type' | 'zone_preference' | 'deal_status' | 'property_type_interest' | 'direction_interest' | 'updated_by'

const EMPTY_ADV_FILTERS: Record<AdvFilterField, string[]> = {
  classification: [], demand_type: [], customer_type: [], finance_type: [], zone_preference: [],
  deal_status: [], property_type_interest: [], direction_interest: [], updated_by: [],
}

type FormData = {
  code: string; full_name: string; phone: string; email: string; source_detail: string
  connection_status: string; classification: string
  demand_type: string; customer_type: string; finance_type: string; zone_preference: string
  deal_status: string; property_type_interest: string; area_interest: string; direction_interest: string
  notes: string
}

export default function Customers() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [openForm, setOpenForm] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [careCustomer, setCareCustomer] = useState<Customer | null>(null)
  const [newLogType, setNewLogType] = useState('call')
  const [newLogContent, setNewLogContent] = useState('')
  const [openAdvFilter, setOpenAdvFilter] = useState(false)
  const [advFilters, setAdvFilters] = useState<Record<AdvFilterField, string[]>>(EMPTY_ADV_FILTERS)
  const isAdmin = !!useAuthStore(s => s.user)?.is_admin
  const qc = useQueryClient()

  // "Phân khu quan tâm" là ô nhập tự do nên không có danh sách cố định như dự án — lấy các giá trị
  // đã từng nhập (trong phạm vi khách đang xem) để hiện checkbox ở sidebar nâng cao, giống hệt cách
  // làm cho Tòa/Phân khu/Đường bên Kho sản phẩm.
  const { data: filterOptionsData } = useQuery({
    queryKey: ['customers-filter-options'],
    queryFn: () => customersApi.filterOptions(),
  })
  const zoneOptions: string[] = filterOptionsData?.data?.zone_preference ?? []

  const { data: usersData } = useQuery({
    queryKey: ['users-select'],
    queryFn: () => usersApi.list(),
  })
  const staffUsers: User[] = usersData?.data ?? []

  const toggleAdvFilter = (field: AdvFilterField, value: string) => {
    setAdvFilters(prev => ({
      ...prev,
      [field]: prev[field].includes(value) ? prev[field].filter(v => v !== value) : [...prev[field], value],
    }))
    setPage(1)
  }
  const resetAdvFilters = () => { setAdvFilters(EMPTY_ADV_FILTERS); setPage(1) }
  const advFilterCount = Object.values(advFilters).reduce((sum, arr) => sum + arr.length, 0)

  const renderAdvFilterSection = (title: string, field: AdvFilterField, options: { value: string; label: string }[]) => (
    <div className="filter-section">
      <p className="filter-section-title">{title}</p>
      {options.map(o => (
        <label key={o.value} className="filter-checkbox">
          <input type="checkbox" checked={advFilters[field].includes(o.value)} onChange={() => toggleAdvFilter(field, o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  )

  const params: Record<string, unknown> = {
    page, per_page: 20, search: search || undefined,
    classification: advFilters.classification.join(',') || undefined,
    demand_type: advFilters.demand_type.join(',') || undefined,
    customer_type: advFilters.customer_type.join(',') || undefined,
    finance_type: advFilters.finance_type.join(',') || undefined,
    zone_preference: advFilters.zone_preference.join(',') || undefined,
    deal_status: advFilters.deal_status.join(',') || undefined,
    property_type_interest: advFilters.property_type_interest.join(',') || undefined,
    direction_interest: advFilters.direction_interest.join(',') || undefined,
    updated_by: advFilters.updated_by.join(',') || undefined,
  }
  if (tab === 'not_connected') params.connection_status = 'not_connected'
  if (tab === 'connected') params.connection_status = 'connected'
  if (tab === 'referrer') params.tab = 'referrer'

  const { data, isLoading } = useQuery({
    queryKey: ['customers', params],
    queryFn: () => customersApi.list(params),
  })

  const customers: Customer[] = data?.data ?? []
  const total = parseInt(data?.headers?.['x-wp-total'] ?? '0')
  const totalPages = parseInt(data?.headers?.['x-wp-totalpages'] ?? '1')

  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<FormData>()
  // Tài chính đổi cả bộ tùy chọn theo Nhu cầu (mua/thuê) — theo dõi để hiện đúng thang tiền bên dưới.
  const demandType = watch('demand_type')
  const financeOptions = demandType === 'rent' ? CUSTOMER_FINANCE_RENT_LABELS : CUSTOMER_FINANCE_BUY_LABELS

  const saveMutation = useMutation({
    mutationFn: (d: FormData) => editing ? customersApi.update(editing.id, d) : customersApi.create(d),
    onSuccess: () => {
      toast.success(editing ? 'Cập nhật thành công!' : 'Thêm mới thành công!')
      qc.invalidateQueries({ queryKey: ['customers'] })
      setOpenForm(false); setEditing(null); reset()
    },
    onError: () => toast.error('Có lỗi xảy ra!'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => customersApi.delete(id),
    onSuccess: () => { toast.success('Đã xóa!'); qc.invalidateQueries({ queryKey: ['customers'] }); setDeleteId(null) },
    onError: () => toast.error('Không thể xóa!'),
  })

  const handleEdit = (c: Customer) => {
    setEditing(c)
    reset({
      code: c.code, full_name: c.full_name, phone: c.phone, email: c.email, source_detail: c.source_detail,
      connection_status: c.connection_status, classification: c.classification,
      demand_type: c.demand_type, customer_type: c.customer_type, finance_type: c.finance_type, zone_preference: c.zone_preference,
      deal_status: c.deal_status, property_type_interest: c.property_type_interest, area_interest: c.area_interest, direction_interest: c.direction_interest,
      notes: c.notes,
    })
    setOpenForm(true)
  }

  const { data: careLogsData } = useQuery({
    queryKey: ['care-logs', careCustomer?.id],
    queryFn: () => careLogsApi.list(careCustomer!.id),
    enabled: !!careCustomer,
  })
  const careLogs: CareLog[] = careLogsData?.data ?? []

  const addLogMutation = useMutation({
    mutationFn: () => careLogsApi.create({ customer_id: careCustomer!.id, log_type: newLogType, content: newLogContent }),
    onSuccess: () => {
      toast.success('Đã thêm vào nhật ký')
      qc.invalidateQueries({ queryKey: ['care-logs', careCustomer?.id] })
      setNewLogContent('')
    },
    onError: () => toast.error('Có lỗi xảy ra!'),
  })

  const deleteLogMutation = useMutation({
    mutationFn: (id: number) => careLogsApi.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['care-logs', careCustomer?.id] }) },
  })

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Danh sách khách hàng</h1>
        <button className="btn-primary" onClick={() => { setEditing(null); reset({ connection_status: 'not_connected', demand_type: 'buy', deal_status: 'in_progress' }); setOpenForm(true) }}>
          <Plus size={16} /> Tạo mới
        </button>
      </div>

      {/* Tabs */}
      <div className="tab-nav">
        {TABS.map(t => (
          <button key={t.value} className={`tab-item ${tab === t.value ? 'active' : ''}`} onClick={() => { setTab(t.value); setPage(1) }}>
            {t.label} {t.value === 'all' && <span className="ml-1 text-gray-400">{total}</span>}
          </button>
        ))}
      </div>

      {/* Filter */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="input pl-9 w-52" placeholder="Tìm kiếm" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
        </div>
        <button
          className={`btn-secondary gap-2 ${advFilterCount > 0 ? '!border-brand !text-brand' : ''}`}
          onClick={() => setOpenAdvFilter(true)}
        >
          <SlidersHorizontal size={14} /> Bộ lọc nâng cao
          {advFilterCount > 0 && <span className="badge-blue ml-1">{advFilterCount}</span>}
        </button>
      </div>

      <div className="bds-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                {['Mã khách hàng', 'Tên khách', 'Phân loại ưu tiên', 'Nhu cầu', 'Loại khách', 'Tài chính', 'Phân khu', 'Trạng thái', 'Loại BĐS quan tâm', 'Diện tích', 'Hướng', 'Thông tin ghi chú', 'Thời gian', 'Nhân viên cập nhật', 'Thao tác'].map(h => (
                  <th key={h} className="table-header">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={15}><LoadingState /></td></tr>
              ) : customers.length === 0 ? (
                <tr><td colSpan={15}><EmptyState message="Không tìm thấy liên hệ phù hợp" /></td></tr>
              ) : customers.map(c => (
                <tr key={c.id} className="table-row">
                  <td className="table-cell text-gray-500">{c.code || '--'}</td>
                  <td className="table-cell">
                    <div className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ${getAvatarColor(c.full_name)}`}>
                        {getInitials(c.full_name)}
                      </div>
                      <div>
                        <p className="font-medium text-gray-800 cursor-pointer hover:text-brand" onClick={() => handleEdit(c)}>
                          {c.full_name}
                        </p>
                        {c.phone && (
                          <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                            <Phone size={10} /> {c.phone}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="table-cell">{c.classification ? <Badge label={LEAD_CLASSIFICATION_LABELS[c.classification] ?? c.classification} color={(LEAD_CLASSIFICATION_COLORS[c.classification] ?? 'gray') as never} /> : <span className="text-gray-400">--</span>}</td>
                  <td className="table-cell text-gray-500">{CUSTOMER_DEMAND_TYPE_LABELS[c.demand_type] ?? c.demand_type ?? '--'}</td>
                  <td className="table-cell text-gray-500">{c.customer_type ? (CUSTOMER_TYPE_LABELS[c.customer_type] ?? c.customer_type) : '--'}</td>
                  <td className="table-cell text-gray-500">{c.finance_type ? (CUSTOMER_FINANCE_BUY_LABELS[c.finance_type] ?? CUSTOMER_FINANCE_RENT_LABELS[c.finance_type] ?? c.finance_type) : '--'}</td>
                  <td className="table-cell text-gray-500">{c.zone_preference || '--'}</td>
                  <td className="table-cell">
                    <Badge label={CUSTOMER_DEAL_STATUS_LABELS[c.deal_status] ?? c.deal_status} color={(CUSTOMER_DEAL_STATUS_COLORS[c.deal_status] ?? 'gray') as never} dot />
                  </td>
                  <td className="table-cell text-gray-500">{c.property_type_interest || '--'}</td>
                  <td className="table-cell text-gray-500">{c.area_interest || '--'}</td>
                  <td className="table-cell text-gray-500">{c.direction_interest || '--'}</td>
                  <td className="table-cell text-gray-500 max-w-[180px] truncate" title={c.notes}>{c.notes || '--'}</td>
                  <td className="table-cell text-gray-400">{formatDate(c.updated_at)}</td>
                  <td className="table-cell text-gray-500">{c.updated_by_name || '--'}</td>
                  <td className="table-cell">
                    <div className="flex gap-2">
                      <button className="text-xs text-blue-500 hover:underline" onClick={() => handleEdit(c)}>Sửa</button>
                      <button className="text-xs text-gray-500 hover:underline flex items-center gap-1" onClick={() => setCareCustomer(c)}>
                        <History size={12} /> Nhật ký
                      </button>
                      {isAdmin && <button className="text-xs text-red-500 hover:underline" onClick={() => setDeleteId(c.id)}>Xóa</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={total} perPage={20} onChange={setPage} />
      </div>

      {/* Advanced filter sidebar */}
      <Drawer
        open={openAdvFilter}
        onClose={() => setOpenAdvFilter(false)}
        title="Bộ lọc nâng cao"
        footer={
          <>
            <button className="btn-secondary" onClick={resetAdvFilters} disabled={advFilterCount === 0}>Xóa tất cả</button>
            <button className="btn-primary" onClick={() => setOpenAdvFilter(false)}>Xong</button>
          </>
        }
      >
        {renderAdvFilterSection('Phân loại ưu tiên', 'classification', Object.entries(LEAD_CLASSIFICATION_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Nhu cầu', 'demand_type', Object.entries(CUSTOMER_DEMAND_TYPE_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Loại khách', 'customer_type', Object.entries(CUSTOMER_TYPE_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Tài chính', 'finance_type', Object.entries(CUSTOMER_FINANCE_ALL_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Phân khu quan tâm', 'zone_preference', zoneOptions.map(v => ({ value: v, label: v })))}
        {renderAdvFilterSection('Trạng thái', 'deal_status', Object.entries(CUSTOMER_DEAL_STATUS_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Loại BĐS quan tâm', 'property_type_interest', PROPERTY_TYPE_OPTIONS.map(t => ({ value: t, label: t })))}
        {renderAdvFilterSection('Hướng quan tâm', 'direction_interest', DIRECTION_OPTIONS.map(d => ({ value: d, label: d })))}
        {renderAdvFilterSection('Nhân viên cập nhật', 'updated_by', staffUsers.map(u => ({ value: String(u.id), label: u.display_name })))}
      </Drawer>

      {/* Form Modal */}
      <Modal
        open={openForm}
        onClose={() => { setOpenForm(false); setEditing(null) }}
        title={editing ? 'Cập nhật khách hàng' : 'Tạo mới khách hàng'}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => { setOpenForm(false); setEditing(null) }}>Hủy</button>
            <button className="btn-primary" onClick={handleSubmit(d => saveMutation.mutate(d))} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu'}
            </button>
          </>
        }
      >
        <form className="form-grid" onSubmit={e => e.preventDefault()}>
          <div>
            <label className="label">Mã khách hàng</label>
            <input className="input" {...register('code')} placeholder="VD: 223" />
          </div>
          <div>
            <label className="label">Họ và tên <span className="text-red-500">*</span></label>
            <input className="input" {...register('full_name', { required: true })} placeholder="Nguyễn Văn A" />
            {errors.full_name && <p className="text-red-500 text-xs mt-1">Bắt buộc nhập</p>}
          </div>
          <div>
            <label className="label">Số điện thoại</label>
            <input className="input" {...register('phone')} placeholder="0901234567" />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" {...register('email')} placeholder="example@email.com" />
          </div>
          <div>
            <label className="label">Nhu cầu</label>
            <select className="input" {...register('demand_type', { onChange: () => setValue('finance_type', '') })}>
              {Object.entries(CUSTOMER_DEMAND_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Nguồn chi tiết</label>
            <select className="input" {...register('source_detail')}>
              <option value="">-- Chọn nguồn --</option>
              {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tình trạng kết nối</label>
            <select className="input" {...register('connection_status')}>
              <option value="not_connected">Chưa kết nối</option>
              <option value="connected">Đã kết nối</option>
            </select>
          </div>
          <div>
            <label className="label">Phân loại ưu tiên</label>
            <select className="input" {...register('classification')}>
              <option value="">-- Không --</option>
              {Object.entries(LEAD_CLASSIFICATION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Loại khách</label>
            <select className="input" {...register('customer_type')}>
              <option value="">-- Không rõ --</option>
              {Object.entries(CUSTOMER_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tài chính {demandType === 'rent' ? '(thuê)' : '(mua)'}</label>
            <select className="input" {...register('finance_type')}>
              <option value="">-- Chưa rõ --</option>
              {Object.entries(financeOptions).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Phân khu quan tâm</label>
            <input className="input" {...register('zone_preference')} placeholder="VD: Phân khu The Rainbow" />
          </div>
          <div>
            <label className="label">Trạng thái</label>
            <select className="input" {...register('deal_status')}>
              {Object.entries(CUSTOMER_DEAL_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Loại BĐS quan tâm</label>
            <select className="input" {...register('property_type_interest')}>
              <option value="">-- Không rõ --</option>
              {PROPERTY_TYPE_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Diện tích quan tâm</label>
            <input className="input" {...register('area_interest')} placeholder="VD: 80-120m²" />
          </div>
          <div>
            <label className="label">Hướng quan tâm</label>
            <select className="input" {...register('direction_interest')}>
              <option value="">-- Không rõ --</option>
              {DIRECTION_OPTIONS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="form-full">
            <label className="label">Ghi chú</label>
            <textarea className="input" rows={3} {...register('notes')} placeholder="Ghi chú thêm..." />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        loading={deleteMutation.isPending}
      />

      <Modal
        open={!!careCustomer}
        onClose={() => setCareCustomer(null)}
        title={`Nhật ký chăm sóc - ${careCustomer?.full_name ?? ''}`}
        size="lg"
      >
        <div className="flex gap-2 mb-4">
          <select className="input w-40" value={newLogType} onChange={e => setNewLogType(e.target.value)}>
            {Object.entries(CARE_LOG_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input className="input flex-1" placeholder="Nội dung chăm sóc..." value={newLogContent} onChange={e => setNewLogContent(e.target.value)} />
          <button className="btn-primary" disabled={!newLogContent.trim() || addLogMutation.isPending} onClick={() => addLogMutation.mutate()}>
            <Plus size={16} /> Thêm
          </button>
        </div>

        {careLogs.length === 0 ? (
          <EmptyState message="Chưa có nhật ký chăm sóc nào" />
        ) : (
          <div className="relative pl-5 border-l-2 border-gray-100 space-y-4">
            {careLogs.map(log => (
              <div key={log.id} className="relative">
                <span className="absolute -left-[26px] top-0.5 w-3 h-3 rounded-full bg-brand border-2 border-white" />
                <div className="flex items-center justify-between">
                  <p className="text-xs text-gray-400">{formatDateTime(log.log_date)}</p>
                  <button className="text-gray-300 hover:text-red-500" onClick={() => deleteLogMutation.mutate(log.id)}>
                    <Trash2 size={12} />
                  </button>
                </div>
                <p className="text-sm font-medium text-gray-800 mt-0.5">{CARE_LOG_TYPE_LABELS[log.log_type] || log.log_type}</p>
                <p className="text-sm text-gray-600">{log.content}</p>
                {log.created_by_name && <p className="text-xs text-gray-400 mt-0.5">— {log.created_by_name}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  )
}
