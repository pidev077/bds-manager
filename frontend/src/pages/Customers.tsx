import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, SlidersHorizontal, Phone, History, Trash2, Building2, User as UserIcon, HandHelping, Undo2, Inbox } from 'lucide-react'
import { customersApi, careLogsApi, usersApi } from '@/lib/api'
import { useAuthStore, canEditRecord, canEditCustomer, canCareCustomer, canDeleteCareLog } from '@/store/authStore'
import { formatDateTime, getInitials, getAvatarColor } from '@/lib/utils'
import type { Customer, CareLog, User, CustomerClaim } from '@/types'
import {
  CARE_LOG_TYPE_LABELS,
  LEAD_CLASSIFICATION_LABELS, LEAD_CLASSIFICATION_COLORS,
  CUSTOMER_DEMAND_TYPE_LABELS, CUSTOMER_TYPE_LABELS,
  CUSTOMER_DEAL_STATUS_LABELS, CUSTOMER_DEAL_STATUS_COLORS,
  CUSTOMER_FINANCE_BUY_LABELS, CUSTOMER_FINANCE_RENT_LABELS, CUSTOMER_FINANCE_ALL_LABELS,
  PROPERTY_TYPE_OPTIONS, DIRECTION_OPTIONS, CUSTOMER_SOURCES,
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

const SOURCES = CUSTOMER_SOURCES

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
  scope: 'company' | 'personal'; assigned_to: number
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
  const currentUser = useAuthStore(s => s.user)
  const canEditRow = (row: Customer) => canEditCustomer(currentUser, row)
  const isPriv = isAdmin || !!currentUser?.is_manager
  const qc = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()

  // Phạm vi: Tất cả / Khách chung công ty / Khách riêng của tôi (+ admin/quản lý: khách riêng của mọi sale).
  const [searchParams, setSearchParams] = useSearchParams()
  type ScopeTab = 'all' | 'company' | 'mine' | 'personal'
  const scopeParam = searchParams.get('scope')
  const scopeTab: ScopeTab = scopeParam === 'company' || scopeParam === 'mine' || (scopeParam === 'personal' && isPriv) ? scopeParam : 'all'
  const setScopeTab = (v: ScopeTab) => setSearchParams(v === 'all' ? {} : { scope: v }, { replace: true })
  const SCOPE_TABS: { value: typeof scopeTab; label: string; icon: React.ElementType }[] = [
    { value: 'all', label: 'Tất cả', icon: Inbox },
    { value: 'company', label: 'Khách chung công ty', icon: Building2 },
    { value: 'mine', label: 'Khách riêng của tôi', icon: UserIcon },
    ...(isPriv ? [{ value: 'personal' as const, label: 'Khách riêng của mọi sale', icon: UserIcon }] : []),
  ]

  // Xin nhận khách chung / duyệt yêu cầu (admin)
  const [claimTarget, setClaimTarget] = useState<Customer | null>(null)
  const [claimNote, setClaimNote] = useState('')
  const [releaseTarget, setReleaseTarget] = useState<Customer | null>(null)
  const [openClaims, setOpenClaims] = useState(false)

  useEffect(() => {
    const st = location.state as { openClaims?: boolean; openCustomerId?: number } | null
    if (!st) return
    if (st.openClaims && isAdmin) setOpenClaims(true)
    if (st.openCustomerId) customersApi.get(st.openCustomerId).then(r => { setSearch(r.data.full_name); setScopeTab('all'); setPage(1) }).catch(() => {})
    navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state]) // eslint-disable-line react-hooks/exhaustive-deps

  // Menu "Duyệt yêu cầu nhận khách" → /customers?claims=1
  useEffect(() => {
    if (searchParams.get('claims') !== '1') return
    if (isAdmin) setOpenClaims(true)
    const next = new URLSearchParams(searchParams); next.delete('claims')
    setSearchParams(next, { replace: true })
  }, [searchParams]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1) }, [scopeTab])

  const { data: claimsData } = useQuery({
    queryKey: ['customer-claims'],
    queryFn: () => customersApi.claims('pending'),
    enabled: isAdmin,
    refetchInterval: 30_000,
  })
  const claims: CustomerClaim[] = claimsData?.data ?? []

  const claimMutation = useMutation({
    mutationFn: () => customersApi.claim(claimTarget!.id, claimNote),
    onSuccess: () => {
      toast.success('Đã gửi yêu cầu nhận khách — chờ admin duyệt')
      setClaimTarget(null); setClaimNote('')
      qc.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: unknown) => toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Có lỗi xảy ra!'),
  })
  const releaseMutation = useMutation({
    mutationFn: (id: number) => customersApi.release(id),
    onSuccess: () => {
      toast.success('Đã trả khách về kho khách chung')
      setReleaseTarget(null)
      qc.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: () => toast.error('Không trả khách được'),
  })
  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: 'approve' | 'reject' }) => customersApi.decideClaim(id, decision),
    onSuccess: (_r, v) => {
      toast.success(v.decision === 'approve' ? 'Đã duyệt — khách thành khách riêng của sale đó' : 'Đã từ chối yêu cầu')
      qc.invalidateQueries({ queryKey: ['customer-claims'] })
      qc.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: unknown) => toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Có lỗi xảy ra!'),
  })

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
  if (scopeTab !== 'all') params.scope = scopeTab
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
  const formScope = watch('scope')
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
    if (!canEditRow(c)) {
      toast.error(c.scope === 'company'
        ? 'Khách chung chỉ admin được sửa thông tin — bạn có thể ghi nhật ký chăm sóc hoặc bấm "Xin nhận"'
        : 'Bạn chỉ có quyền xem — khách này do sale khác phụ trách')
      return
    }
    setEditing(c)
    reset({
      code: c.code, full_name: c.full_name, phone: c.phone, email: c.email, source_detail: c.source_detail,
      connection_status: c.connection_status, classification: c.classification,
      demand_type: c.demand_type, customer_type: c.customer_type, finance_type: c.finance_type, zone_preference: c.zone_preference,
      deal_status: c.deal_status, property_type_interest: c.property_type_interest, area_interest: c.area_interest, direction_interest: c.direction_interest,
      notes: c.notes,
      scope: c.scope || 'personal', assigned_to: c.assigned_to,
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
        <button className="btn-primary" onClick={() => { setEditing(null); reset({ connection_status: 'not_connected', demand_type: 'buy', deal_status: 'in_progress', scope: 'personal', assigned_to: currentUser?.id }); setOpenForm(true) }}>
          <Plus size={16} /> Tạo mới
        </button>
      </div>

      {/* Phạm vi khách: chung / riêng */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {SCOPE_TABS.map(s => (
          <button
            key={s.value}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-colors ${scopeTab === s.value ? (s.value === 'company' ? 'bg-blue-600 border-blue-600 text-white' : 'bg-brand border-brand text-white') : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'}`}
            onClick={() => { setScopeTab(s.value); setPage(1) }}
          >
            <s.icon size={14} /> {s.label}
          </button>
        ))}
        {isAdmin && (
          <button className={`ml-auto btn-secondary gap-2 ${claims.length ? '!border-orange-400 !text-orange-600' : ''}`} onClick={() => setOpenClaims(true)}>
            <HandHelping size={14} /> Yêu cầu nhận khách
            {claims.length > 0 && <span className="bg-orange-500 text-white text-[10px] font-bold rounded-full px-1.5">{claims.length}</span>}
          </button>
        )}
      </div>
      {scopeTab === 'company' && (
        <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 mb-3">
          Khách chung của công ty: mọi sale đều xem và <b>ghi nhật ký chăm sóc</b> được (nhật ký ghi rõ ai chăm sóc, lúc nào). Sửa thông tin khách chỉ admin.
          Muốn nhận khách về làm khách riêng → bấm <b>"Xin nhận"</b>, admin duyệt.
        </p>
      )}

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
                        <p className="font-medium text-gray-800 cursor-pointer hover:text-brand" onClick={() => canEditRow(c) ? handleEdit(c) : setCareCustomer(c)}>
                          {c.full_name}
                        </p>
                        {c.scope === 'company' ? (
                          <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded px-1.5 py-px">
                            <Building2 size={10} /> KHÁCH CHUNG
                            {isAdmin && !!c.claim_pending_count && <span className="text-orange-600">· {c.claim_pending_count} xin nhận</span>}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 mt-0.5 text-[10px] text-gray-500 bg-gray-50 border border-gray-200 rounded px-1.5 py-px">
                            <UserIcon size={10} /> Riêng · {c.assigned_to === currentUser?.id ? 'của tôi' : (c.assigned_to_name || '--')}
                          </span>
                        )}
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
                  <td className="table-cell text-gray-400 whitespace-nowrap">{formatDateTime(c.updated_at)}</td>
                  <td className="table-cell text-gray-500">{c.updated_by_name || '--'}</td>
                  <td className="table-cell">
                    <div className="flex gap-2">
                      {canEditRow(c) && <button className="text-xs text-blue-500 hover:underline" onClick={() => handleEdit(c)}>Sửa</button>}
                      <button className="text-xs text-gray-500 hover:underline flex items-center gap-1" onClick={() => setCareCustomer(c)}>
                        <History size={12} /> Nhật ký
                      </button>
                      {c.scope === 'company' && !isAdmin && (
                        c.my_claim_pending
                          ? <span className="text-xs text-orange-500 whitespace-nowrap">Đã xin nhận · chờ duyệt</span>
                          : <button className="text-xs text-blue-600 hover:underline flex items-center gap-1 whitespace-nowrap" onClick={() => { setClaimTarget(c); setClaimNote('') }}><HandHelping size={12} /> Xin nhận</button>
                      )}
                      {c.scope !== 'company' && canEditRecord(currentUser, c) && (
                        <button className="text-xs text-gray-500 hover:underline flex items-center gap-1 whitespace-nowrap" title="Trả khách về kho khách chung của công ty" onClick={() => setReleaseTarget(c)}><Undo2 size={12} /> Trả về chung</button>
                      )}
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
          {isAdmin && (
            <>
              <div>
                <label className="label">Loại khách hàng</label>
                <select className="input" {...register('scope')}>
                  <option value="personal">Khách riêng (1 sale phụ trách)</option>
                  <option value="company">Khách chung công ty (ai cũng chăm sóc)</option>
                </select>
              </div>
              {formScope !== 'company' && (
                <div>
                  <label className="label">Sale phụ trách</label>
                  <select className="input" {...register('assigned_to', { valueAsNumber: true })}>
                    {staffUsers.map(u => <option key={u.id} value={u.id}>{u.display_name}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          <div className="form-full">
            <label className="label">Ghi chú</label>
            <textarea className="input" rows={3} {...register('notes')} placeholder="Ghi chú thêm..." />
          </div>
        </form>
      </Modal>

      {/* Xin nhận khách chung */}
      <Modal
        open={!!claimTarget}
        onClose={() => setClaimTarget(null)}
        title={`Xin nhận khách: ${claimTarget?.full_name ?? ''}`}
        size="sm"
        footer={<>
          <button className="btn-secondary" onClick={() => setClaimTarget(null)}>Hủy</button>
          <button className="btn-primary" disabled={claimMutation.isPending} onClick={() => claimMutation.mutate()}>{claimMutation.isPending ? 'Đang gửi...' : 'Gửi yêu cầu'}</button>
        </>}
      >
        <p className="text-sm text-gray-600 mb-3">Khách chung của công ty. Gửi yêu cầu để admin duyệt chuyển khách thành <b>khách riêng của bạn</b>.</p>
        <label className="label">Lý do (không bắt buộc)</label>
        <textarea className="input" rows={3} value={claimNote} onChange={e => setClaimNote(e.target.value)} placeholder="VD: Khách đã hẹn xem nhà với em ngày 10/12" />
      </Modal>

      {/* Trả khách riêng về kho chung */}
      <ConfirmDialog
        open={!!releaseTarget}
        onClose={() => setReleaseTarget(null)}
        onConfirm={() => releaseTarget && releaseMutation.mutate(releaseTarget.id)}
        loading={releaseMutation.isPending}
        title="Trả khách về kho chung"
        message={`Khách "${releaseTarget?.full_name ?? ''}" sẽ thành khách chung của công ty: mọi sale đều chăm sóc được, bạn không còn là người phụ trách. Tiếp tục?`}
      />

      {/* Admin: duyệt yêu cầu nhận khách */}
      <Modal open={openClaims} onClose={() => setOpenClaims(false)} title="Yêu cầu nhận khách chung" size="lg">
        {claims.length === 0 ? (
          <EmptyState message="Không có yêu cầu nào đang chờ duyệt" />
        ) : (
          <div className="divide-y divide-gray-100">
            {claims.map(cl => (
              <div key={cl.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm"><b>{cl.requested_by_name || '--'}</b> xin nhận <b>{cl.customer_name}</b> <span className="text-gray-400">{cl.customer_phone}</span></p>
                  {cl.note && <p className="text-sm text-gray-600 mt-0.5">“{cl.note}”</p>}
                  <p className="text-xs text-gray-400 mt-0.5">{formatDateTime(cl.created_at)}{claims.filter(x => x.customer_id === cl.customer_id).length > 1 && <span className="text-orange-500"> · {claims.filter(x => x.customer_id === cl.customer_id).length} người cùng xin khách này</span>}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button className="btn-secondary text-xs" disabled={decideMutation.isPending} onClick={() => decideMutation.mutate({ id: cl.id, decision: 'reject' })}>Từ chối</button>
                  <button className="btn-primary text-xs" disabled={decideMutation.isPending} onClick={() => decideMutation.mutate({ id: cl.id, decision: 'approve' })}>Duyệt</button>
                </div>
              </div>
            ))}
          </div>
        )}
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
        {!canCareCustomer(currentUser, careCustomer) && (
          <p className="text-xs text-gray-500 bg-gray-50 rounded px-3 py-2 mb-4">Chỉ xem — khách này do sale khác phụ trách, bạn không thêm/xoá nhật ký được.</p>
        )}
        {canCareCustomer(currentUser, careCustomer) && <div className="flex gap-2 mb-4">
          <select className="input w-40" value={newLogType} onChange={e => setNewLogType(e.target.value)}>
            {Object.entries(CARE_LOG_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input className="input flex-1" placeholder="Nội dung chăm sóc..." value={newLogContent} onChange={e => setNewLogContent(e.target.value)} />
          <button className="btn-primary" disabled={!newLogContent.trim() || addLogMutation.isPending} onClick={() => addLogMutation.mutate()}>
            <Plus size={16} /> Thêm
          </button>
        </div>}

        {careLogs.length === 0 ? (
          <EmptyState message="Chưa có nhật ký chăm sóc nào" />
        ) : (
          <div className="relative pl-5 border-l-2 border-gray-100 space-y-4">
            {careLogs.map(log => (
              <div key={log.id} className="relative">
                <span className="absolute -left-[26px] top-0.5 w-3 h-3 rounded-full bg-brand border-2 border-white" />
                <div className="flex items-center justify-between">
                  <p className="text-xs text-gray-400">{formatDateTime(log.log_date)}</p>
                  <button className={`text-gray-300 hover:text-red-500 ${canDeleteCareLog(currentUser, careCustomer, log) ? '' : 'hidden'}`} onClick={() => deleteLogMutation.mutate(log.id)}>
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
