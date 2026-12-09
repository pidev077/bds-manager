import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { Plus, Search, ChevronRight, ChevronLeft, ChevronUp, ChevronDown, Link2, ShoppingCart, ImagePlus, X, SlidersHorizontal, Crown, TrendingUp, TrendingDown, Pencil } from 'lucide-react'
import { propertiesApi, cartApi, projectsApi, roadsApi, zonesApi, usersApi, activityApi, parseError, getMergeableProperty } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { formatArea, formatCurrency, formatDate, formatTime, formatMoneyPrecise, formatPctChange } from '@/lib/utils'
import { fieldLabel, formatDiffValue, diffTrend } from '@/lib/activityLabels'
import type { Property, Project, Road, Zone, User, ActivityLog, PriceHistoryItem, DescriptionHistoryItem } from '@/types'
import { PROPERTY_STATUS_LABELS, PROPERTY_STATUS_COLORS, CONTACT_STATUS_LABELS, PROPERTY_TAG_LABELS, STANDARD_OPTIONS, LISTING_TYPE_LABELS, LEGAL_STATUS_LABELS, getPropertyStatusLabel, COMMISSION_TYPE_LABELS, formatCommission, PROPERTY_TYPE_OPTIONS, DIRECTION_OPTIONS, CUSTOMER_DEMAND_TYPE_LABELS, CUSTOMER_TYPE_LABELS, CUSTOMER_FINANCE_BUY_LABELS, CUSTOMER_FINANCE_RENT_LABELS, LEAD_CLASSIFICATION_LABELS, CUSTOMER_SOURCES } from '@/types'
import EmptyState from '@/components/ui/EmptyState'
import LoadingState from '@/components/ui/LoadingState'
import Pagination from '@/components/ui/Pagination'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import Drawer from '@/components/ui/Drawer'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import MaskedPhone from '@/components/ui/MaskedPhone'
import { InlineMoney, InlineText, InlineInput, InlineSelect } from '@/components/ui/InlineEdit'
import PriceTrend from '@/components/ui/PriceTrend'
import TextDiff from '@/components/ui/TextDiff'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

const PROPERTY_TYPES = PROPERTY_TYPE_OPTIONS

const DIRECTIONS = DIRECTION_OPTIONS

const VIEWS = ['Biển', 'Công viên', 'Quảng trường', 'Sông']

const PRICE_RANGES = [
  { label: 'Dưới 3 tỷ', min: undefined, max: 3_000_000_000 },
  { label: '3-5 tỷ', min: 3_000_000_000, max: 5_000_000_000 },
  { label: '5-10 tỷ', min: 5_000_000_000, max: 10_000_000_000 },
  { label: '10-20 tỷ', min: 10_000_000_000, max: 20_000_000_000 },
  { label: '20-50 tỷ', min: 20_000_000_000, max: 50_000_000_000 },
  { label: 'Trên 50 tỷ', min: 50_000_000_000, max: undefined },
]

// Giá cho thuê lưu theo VNĐ/tháng, biên độ nhỏ hơn nhiều so với giá bán nên cần bộ mốc riêng.
const RENT_PRICE_RANGES = [
  { label: 'Dưới 10tr', min: undefined, max: 10_000_000 },
  { label: '10-20tr', min: 10_000_000, max: 20_000_000 },
  { label: '20-30tr', min: 20_000_000, max: 30_000_000 },
  { label: '30-50tr', min: 30_000_000, max: 50_000_000 },
  { label: 'Trên 50tr', min: 50_000_000, max: undefined },
]

// Sắp xếp áp dụng cho giá / diện tích / thời gian cập nhật — backend nhận riêng 2 param sort & order,
// gộp chung "field:order" ở đây cho gọn 1 ô chọn.
const SORT_OPTIONS = [
  { value: 'updated_at:desc', label: 'Cập nhật mới nhất' },
  { value: 'updated_at:asc', label: 'Cập nhật cũ nhất' },
  { value: 'price:asc', label: 'Giá: Thấp đến cao' },
  { value: 'price:desc', label: 'Giá: Cao đến thấp' },
  { value: 'area_gross:asc', label: 'Diện tích: Thấp đến cao' },
  { value: 'area_gross:desc', label: 'Diện tích: Cao đến thấp' },
]

const AREA_RANGES = [
  { label: 'Dưới 80m²', min: undefined, max: 80 },
  { label: '80-120m²', min: 80, max: 120 },
  { label: 'Trên 120m²', min: 120, max: undefined },
]

const ADV_AREA_RANGES = [
  { label: 'Dưới 50m²', min: undefined, max: 50 },
  { label: '50 - 100m²', min: 50, max: 100 },
  { label: '100 - 150m²', min: 100, max: 150 },
  { label: '150 - 300m²', min: 150, max: 300 },
  { label: '300 - 500m²', min: 300, max: 500 },
  { label: 'Trên 500m²', min: 500, max: undefined },
]

// So khớp 2 số float từ preset (có thể undefined) với giá trị đang chọn để tô sáng đúng ô đang active.
const rangeMatches = (min?: number, max?: number, selMin?: number, selMax?: number) => selMin === min && selMax === max

// Các tiêu chí "lọc sâu" chưa có ô lọc riêng ở đầu trang — gom vào sidebar Bộ lọc nâng cao,
// mỗi tiêu chí cho check nhiều giá trị cùng lúc (VD: tick cả "Liền kề" và "Biệt thự").
type AdvFilterField = 'project_name' | 'standard' | 'tag' | 'contact_status' | 'direction' | 'balcony_direction' | 'bedrooms' | 'bathrooms' | 'block' | 'zone' | 'road' | 'updated_by'

const EMPTY_ADV_FILTERS: Record<AdvFilterField, string[]> = {
  project_name: [], standard: [], tag: [], contact_status: [], direction: [], balcony_direction: [], bedrooms: [], bathrooms: [],
  block: [], zone: [], road: [], updated_by: [],
}

// Nhà phố thường có nhiều phòng ngủ/toilet hơn căn hộ — thêm mốc "6+" gộp mọi giá trị từ 6 trở lên
// thay vì liệt kê từng số, backend hiểu "6+" là bedrooms/bathrooms >= 6 (xem add_room_count_where).
const ROOM_COUNT_OPTIONS = ['1', '2', '3', '4', '5', '6+']

// Tòa/Phân khu/Đường là ô nhập tự do nên danh sách gợi ý có thể rất dài — thay vì liệt kê hết bằng
// checkbox (chiếm nhiều chỗ), cho gõ tìm rồi bấm chọn từ gợi ý, giống ô search thu gọn.
function SearchableFilterSection({ title, selected, options, onToggle }: {
  title: string; selected: string[]; options: string[]; onToggle: (value: string) => void
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const q = query.trim().toLowerCase()
  const suggestions = options
    .filter(o => !selected.includes(o) && (!q || o.toLowerCase().includes(q)))
    .slice(0, 8)

  return (
    <div className="filter-section">
      <p className="filter-section-title">{title}</p>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {selected.map(v => (
            <span key={v} className="inline-flex items-center gap-1 bg-brand/10 text-brand text-xs px-2 py-1 rounded-md">
              {v}
              <button type="button" onClick={() => onToggle(v)} className="hover:text-red-500">
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <input
          className="input"
          placeholder={`Tìm ${title.toLowerCase()}...`}
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {open && suggestions.length > 0 && (
          <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-md shadow-lg max-h-48 overflow-y-auto">
            {suggestions.map(o => (
              <button
                key={o}
                type="button"
                className="block w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                onMouseDown={e => e.preventDefault()}
                onClick={() => { onToggle(o); setQuery('') }}
              >
                {o}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

type FormData = {
  title: string; project_name: string; block: string; zone: string; floor: string
  unit_number: string; area_gross: number; area_net: number; bedrooms: number
  bathrooms: number; direction: string; balcony_direction: string; view_type: string; price: number
  price_per_sqm: number; price_rent: number; road: string; dim_width: number; dim_length: number; tag: string
  listing_type: string; property_type: string; fund_type: string; status: string; standard: string; description: string
  legal_status: string
  commission_sale_type: string; commission_sale_value: number; commission_rent_type: string; commission_rent_value: number
  owner_name: string; owner_phone: string; owner_phone_2: string; owner_email: string; contact_status: string
  owner_notes: string
  // Chuyển chủ nhà sang Kho khách hàng (khách đầu tư vừa bán vừa là khách tiềm năng) — các ô cust_* là
  // trường riêng của khách hàng, tên/SĐT/email lấy luôn từ ô chủ nhà ở trên.
  sync_to_customer: boolean
  cust_demand_type: string; cust_customer_type: string; cust_finance_type: string; cust_classification: string
  cust_source_detail: string; cust_zone_preference: string; cust_property_type_interest: string
  cust_area_interest: string; cust_direction_interest: string
  web_description: string; sale_contact: string; video_url: string
}

const CUSTOMER_SYNC_FIELDS = [
  'cust_demand_type', 'cust_customer_type', 'cust_finance_type', 'cust_classification', 'cust_source_detail',
  'cust_zone_preference', 'cust_property_type_interest', 'cust_area_interest', 'cust_direction_interest',
] as const

// "Ngang x dài" lưu trong DB dưới dạng 1 chuỗi (cột dimensions hiện có) nhưng form nhập 2 ô số riêng
// theo đúng layout yêu cầu — ghép/tách chuỗi ngay tại đây, không cần đổi schema.
const parseDimensions = (dimensions: string | undefined): { dim_width?: number; dim_length?: number } => {
  const [w, l] = (dimensions || '').split(/x/i).map(s => parseFloat(s.trim()))
  return { dim_width: Number.isFinite(w) ? w : undefined, dim_length: Number.isFinite(l) ? l : undefined }
}

const buildDimensions = (dim_width?: number, dim_length?: number): string =>
  (dim_width || dim_length) ? `${dim_width ?? ''}x${dim_length ?? ''}` : ''

// Ảnh chọn trước khi căn được lưu (chưa có id để upload thật) — giữ kèm object URL để preview,
// nhớ revokeObjectURL khi bỏ chọn/đóng form để khỏi rò rỉ bộ nhớ.
type StagedImage = { file: File; url: string }

// cartMode: trang Giỏ hàng bán / cho thuê dùng lại nguyên bảng Kho sản phẩm (đủ cột, sửa nhanh, lịch sử giá...),
// chỉ hiện các căn trong giỏ cá nhân của người đang đăng nhập, cố định theo mảng bán/cho thuê.
export default function Properties({ cartMode, cartTitle, headerAction }: { cartMode?: 'sale' | 'rent'; cartTitle?: string; headerAction?: ReactNode } = {}) {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [filterProject, setFilterProject] = useState('')
  const [filterListingTypeState, setFilterListingType] = useState('')
  const filterListingType = cartMode ?? filterListingTypeState
  const [filterStatus, setFilterStatus] = useState('')
  const [filterFundType, setFilterFundType] = useState('')
  const [filterCreatedToday, setFilterCreatedToday] = useState(false)
  // "field:order" gộp chung 1 ô chọn cho gọn — tách ra khi build params gửi API (xem SORT_OPTIONS).
  const [sortBy, setSortBy] = useState('updated_at:desc')
  const [filterPriceRange, setFilterPriceRange] = useState<number | null>(null)
  const [filterAreaRange, setFilterAreaRange] = useState<number | null>(null)
  const [filterView, setFilterView] = useState('')
  const [filterOwnerPhone, setFilterOwnerPhone] = useState('')
  const [filterContactStatus, setFilterContactStatus] = useState('')
  const [typeTab, setTypeTab] = useState('all')
  const [openAdvFilter, setOpenAdvFilter] = useState(false)
  const [advFilters, setAdvFilters] = useState<Record<AdvFilterField, string[]>>(EMPTY_ADV_FILTERS)
  // Giá/diện tích trong sidebar nâng cao: chọn preset hay gõ tay đều ghi vào cùng 1 cặp state
  // (số VNĐ/m² thực) — bấm preset tự điền vào 2 ô "Tối thiểu"/"Tối đa", gõ tay cũng cập nhật luôn
  // trạng thái active của preset (khớp đúng min/max mới tô sáng), khỏi phải đồng bộ 2 nơi.
  const [advPriceMin, setAdvPriceMin] = useState<number | undefined>(undefined)
  const [advPriceMax, setAdvPriceMax] = useState<number | undefined>(undefined)
  const [advAreaMin, setAdvAreaMin] = useState<number | undefined>(undefined)
  const [advAreaMax, setAdvAreaMax] = useState<number | undefined>(undefined)
  const [priceSectionOpen, setPriceSectionOpen] = useState(true)
  const [areaSectionOpen, setAreaSectionOpen] = useState(true)
  const [openForm, setOpenForm] = useState(false)
  const [editing, setEditing] = useState<Property | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [viewing, setViewing] = useState<Property | null>(null)
  const [imageTarget, setImageTarget] = useState<Property | null>(null)
  const [imageTab, setImageTab] = useState<'property' | 'document'>('property')
  // Căn chưa lưu thì chưa có id để upload — giữ file tạm ở đây (kèm object URL để preview), chờ tạo
  // xong mới đẩy lên thật (xem uploadPendingImages/saveMutation).
  const [pendingPropertyImages, setPendingPropertyImages] = useState<StagedImage[]>([])
  const [pendingDocumentImages, setPendingDocumentImages] = useState<StagedImage[]>([])
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const currentUser = useAuthStore(s => s.user)
  const isAdmin = !!currentUser?.is_admin
  // Nhân viên bị giới hạn phân khúc thì ẩn luôn tab của phân khúc mình không phụ trách (backend cũng
  // đã tự lọc, ẩn tab ở đây chỉ để đỡ rối mắt — không phải lớp bảo mật).
  const canSeeSaleTab = isAdmin || !!currentUser?.is_manager || !currentUser?.segment || currentUser.segment !== 'rent'
  const canSeeRentTab = isAdmin || !!currentUser?.is_manager || !currentUser?.segment || currentUser.segment !== 'sale'
  const qc = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()

  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list(),
  })
  const projects: Project[] = projectsData?.data ?? []

  // Đường/Phân khu nay là kho dữ liệu tên cố định (giống Dự án) thay vì ô nhập tự do — nhân viên chỉ
  // chọn từ danh sách này, quản lý thêm/sửa/xóa ở trang riêng "Quản lý đường / phân khu".
  const { data: roadsData } = useQuery({
    queryKey: ['roads'],
    queryFn: () => roadsApi.list(),
  })
  const roads: Road[] = roadsData?.data ?? []

  const { data: zonesData } = useQuery({
    queryKey: ['zones'],
    queryFn: () => zonesApi.list(),
  })
  const zones: Zone[] = zonesData?.data ?? []

  // Tòa vẫn là ô nhập tự do trên form nên không có danh sách cố định như Dự án — lấy các giá trị đã
  // từng nhập để hiện gợi ý ở sidebar nâng cao. Đường/Phân khu dùng thẳng kho dữ liệu cố định ở trên.
  const { data: filterOptionsData } = useQuery({
    queryKey: ['properties-filter-options'],
    queryFn: () => propertiesApi.filterOptions(),
  })
  const blockOptions: string[] = filterOptionsData?.data?.block ?? []
  const zoneOptions: string[] = zones.map(z => z.name)
  const roadOptions: string[] = roads.map(r => r.name)

  // Số nhỏ cạnh tab Bán/Cho thuê báo cho cả team biết hôm nay có căn vừa được cập nhật — tự làm mới
  // mỗi 30s (giống badge thông báo ở Navbar) để không cần F5 mới thấy người khác vừa đổi gì.
  const { data: updatedTodayData } = useQuery({
    queryKey: ['properties-updated-today-counts'],
    queryFn: () => propertiesApi.updatedTodayCounts(),
    refetchInterval: 30_000,
  })
  const updatedTodaySale: number = updatedTodayData?.data?.sale ?? 0
  const updatedTodayRent: number = updatedTodayData?.data?.rent ?? 0

  // Bấm vào tab Bán/Cho thuê để xem thì coi như đã đọc — chỉ mất số với đúng người vừa bấm, người
  // khác chưa xem vẫn thấy số như cũ (server ghi riêng theo từng user, xem mark_updated_seen).
  const markUpdatedSeenMutation = useMutation({
    mutationFn: (listingType: 'sale' | 'rent') => propertiesApi.markUpdatedSeen(listingType),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['properties-updated-today-counts'] }),
  })

  const { data: usersData } = useQuery({
    queryKey: ['users-select'],
    queryFn: () => usersApi.list(),
  })
  const staffUsers: User[] = usersData?.data ?? []

  // Giỏ hàng cá nhân của sale đang đăng nhập: bấm icon giỏ là thêm thẳng căn vào giỏ của mình (không chọn khách).
  const { data: cartIdsData } = useQuery({
    queryKey: ['cart', 'property-ids'],
    queryFn: () => cartApi.propertyIds(),
  })
  const cartPropertyIds = new Set<number>(cartIdsData?.data ?? [])

  const addToCartMutation = useMutation({
    mutationFn: (p: Property) => cartApi.add({ property_id: p.id }),
    onSuccess: (res, p) => {
      const goesTo = p.listing_type === 'rent' ? 'Giỏ hàng cho thuê' : p.listing_type === 'both' ? 'Giỏ hàng bán và Giỏ hàng cho thuê' : 'Giỏ hàng bán'
      if (res.data?.already) toast(`Căn này đã có trong giỏ của bạn (${goesTo})`, { icon: 'ℹ️' })
      else toast.success(`Đã thêm vào ${goesTo} của bạn`)
      qc.invalidateQueries({ queryKey: ['cart'] })
    },
    onError: (err) => toast.error(parseError(err).message || 'Có lỗi xảy ra!'),
  })
  const removeFromCartMutation = useMutation({
    mutationFn: (p: Property) => cartApi.removeByProperty(p.id),
    onSuccess: () => {
      toast.success('Đã bỏ căn khỏi giỏ hàng của bạn')
      qc.invalidateQueries({ queryKey: ['cart'] })
      qc.invalidateQueries({ queryKey: ['properties'] })
    },
    onError: () => toast.error('Không bỏ được căn khỏi giỏ!'),
  })

  const uploadImageMutation = useMutation({
    mutationFn: ({ id, file, type }: { id: number; file: File; type: 'property' | 'document' }) => {
      const fd = new FormData()
      fd.append('file', file)
      return propertiesApi.uploadImage(id, fd, type)
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['properties'] })
      setImageTarget(res.data)
      // Ảnh quản lý ngay trong form sửa (không qua modal riêng) cũng phải thấy ảnh mới ngay,
      // không đợi đóng form mở lại.
      setEditing(prev => (prev && prev.id === res.data.id ? res.data : prev))
    },
    onError: () => toast.error('Tải ảnh lên thất bại!'),
  })

  const deleteImageMutation = useMutation({
    mutationFn: ({ id, url, type }: { id: number; url: string; type: 'property' | 'document' }) => propertiesApi.deleteImage(id, url, type),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['properties'] })
      setImageTarget(res.data)
      setEditing(prev => (prev && prev.id === res.data.id ? res.data : prev))
    },
    onError: () => toast.error('Xóa ảnh thất bại!'),
  })

  const activePriceRanges = filterListingType === 'rent' ? RENT_PRICE_RANGES : PRICE_RANGES
  const priceRange = filterPriceRange !== null ? activePriceRanges[filterPriceRange] : undefined
  const areaRange = filterAreaRange !== null ? AREA_RANGES[filterAreaRange] : undefined

  // Ô lọc nhanh (đầu trang) và preset/gõ tay trong sidebar nâng cao đều là điều kiện >=/<= độc lập,
  // cùng áp dụng thì kết quả phải thoả CẢ HAI — lấy min lớn nhất và max nhỏ nhất trong các mốc đang có.
  const combineMin = (...vals: (number | undefined)[]) => {
    const nums = vals.filter((v): v is number => v !== undefined)
    return nums.length ? Math.max(...nums) : undefined
  }
  const combineMax = (...vals: (number | undefined)[]) => {
    const nums = vals.filter((v): v is number => v !== undefined)
    return nums.length ? Math.min(...nums) : undefined
  }

  const toggleAdvFilter = (field: AdvFilterField, value: string) => {
    setAdvFilters(prev => ({
      ...prev,
      [field]: prev[field].includes(value) ? prev[field].filter(v => v !== value) : [...prev[field], value],
    }))
    setPage(1)
  }
  const resetAdvFilters = () => {
    setAdvFilters(EMPTY_ADV_FILTERS)
    setAdvPriceMin(undefined); setAdvPriceMax(undefined)
    setAdvAreaMin(undefined); setAdvAreaMax(undefined)
    setPage(1)
  }
  const advFilterCount = Object.values(advFilters).reduce((sum, arr) => sum + arr.length, 0)
    + (advPriceMin !== undefined || advPriceMax !== undefined ? 1 : 0)
    + (advAreaMin !== undefined || advAreaMax !== undefined ? 1 : 0)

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

  // Dùng chung cho "Giá theo bảng giá" và "Diện tích đất": lưới preset bấm nhanh + 2 ô gõ tay
  // Tối thiểu/Tối đa cùng ghi vào 1 cặp state, có nút "Đặt lại" và thu gọn riêng cho từng mục.
  const renderRangeFilterSection = (
    title: string, unit: string, ranges: { label: string; min?: number; max?: number }[],
    min: number | undefined, max: number | undefined,
    setMin: (v: number | undefined) => void, setMax: (v: number | undefined) => void,
    open: boolean, setOpen: (v: boolean) => void,
  ) => (
    <div className="filter-section">
      <div className="flex items-center justify-between mb-2">
        <p className="filter-section-title !mb-0">{title}</p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="text-xs text-gray-400 hover:text-brand disabled:opacity-40 disabled:hover:text-gray-400"
            disabled={min === undefined && max === undefined}
            onClick={() => { setMin(undefined); setMax(undefined); setPage(1) }}
          >
            Đặt lại
          </button>
          <button type="button" className="text-gray-400 hover:text-gray-600" onClick={() => setOpen(!open)}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>
      {open && (
        <>
          <div className="filter-pill-grid">
            {ranges.map(r => (
              <button
                key={r.label}
                type="button"
                className={`filter-pill ${rangeMatches(r.min, r.max, min, max) ? 'active' : ''}`}
                onClick={() => { setMin(r.min); setMax(r.max); setPage(1) }}
              >
                {r.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 mb-1.5">hoặc nhập khoảng (đơn vị {unit})</p>
          <div className="flex items-center gap-2">
            <input
              type="number" className="input" placeholder="Tối thiểu" value={min ?? ''}
              onChange={e => { setMin(e.target.value === '' ? undefined : Number(e.target.value)); setPage(1) }}
            />
            <span className="text-gray-300">—</span>
            <input
              type="number" className="input" placeholder="Tối đa" value={max ?? ''}
              onChange={e => { setMax(e.target.value === '' ? undefined : Number(e.target.value)); setPage(1) }}
            />
          </div>
        </>
      )}
    </div>
  )

  // Dự án / Trạng thái liên hệ đã có ô lọc nhanh riêng (1 giá trị) — sidebar nâng cao chỉ bổ sung thêm
  // lựa chọn, gộp chung danh sách với ô lọc nhanh rồi lọc theo IN (...) chứ không thay thế nhau.
  const projectNameFilters = Array.from(new Set([filterProject, ...advFilters.project_name].filter(Boolean)))
  const contactStatusFilters = Array.from(new Set([filterContactStatus, ...advFilters.contact_status].filter(Boolean)))

  const params = {
    page, per_page: 20, search: search || undefined,
    project_name: projectNameFilters.length ? projectNameFilters.join(',') : undefined,
    listing_type: filterListingType || undefined,
    in_cart: cartMode ? 1 : undefined,
    property_type: typeTab !== 'all' ? typeTab : undefined,
    status: filterStatus || undefined,
    fund_type: filterFundType || undefined,
    created_today: filterCreatedToday || undefined,
    view_type: filterView || undefined,
    price_min: combineMin(priceRange?.min, advPriceMin), price_max: combineMax(priceRange?.max, advPriceMax),
    area_min: combineMin(areaRange?.min, advAreaMin), area_max: combineMax(areaRange?.max, advAreaMax),
    owner_phone: filterOwnerPhone || undefined,
    contact_status: contactStatusFilters.length ? contactStatusFilters.join(',') : undefined,
    standard: advFilters.standard.join(',') || undefined,
    tag: advFilters.tag.join(',') || undefined,
    direction: advFilters.direction.join(',') || undefined,
    balcony_direction: advFilters.balcony_direction.join(',') || undefined,
    bedrooms: advFilters.bedrooms.join(',') || undefined,
    bathrooms: advFilters.bathrooms.join(',') || undefined,
    block: advFilters.block.join(',') || undefined,
    zone: advFilters.zone.join(',') || undefined,
    road: advFilters.road.join(',') || undefined,
    updated_by: advFilters.updated_by.join(',') || undefined,
    sort: sortBy.split(':')[0], order: sortBy.split(':')[1],
  }

  const { data, isLoading } = useQuery({
    queryKey: ['properties', params],
    queryFn: () => propertiesApi.list(params),
  })

  const properties: Property[] = data?.data ?? []
  const total = parseInt(data?.headers?.['x-wp-total'] ?? '0')
  const totalPages = parseInt(data?.headers?.['x-wp-totalpages'] ?? '1')

  const { data: similarData } = useQuery({
    queryKey: ['similar-properties', viewing?.id],
    queryFn: () => propertiesApi.similar(viewing!.id),
    enabled: !!viewing,
  })
  const similarProperties: Property[] = similarData?.data ?? []

  const { data: sameOwnerData } = useQuery({
    queryKey: ['same-owner-properties', viewing?.id],
    queryFn: () => propertiesApi.sameOwner(viewing!.id),
    enabled: !!viewing,
  })
  const sameOwnerProperties: Property[] = sameOwnerData?.data ?? []

  // Lịch sử cập nhật đầy đủ (ai đổi field gì, lúc mấy giờ mấy phút) hiện thẳng trong modal chi tiết
  // thay vì bắt admin phải mở riêng trang Nhật ký hoạt động rồi lọc theo ID căn — /activity hiện chỉ
  // cho phép đúng admin (không phải manager) gọi, xem class-bds-api-activity.php nên chỉ bật khi isAdmin.
  const { data: propertyHistoryData } = useQuery({
    queryKey: ['property-history', viewing?.id],
    queryFn: () => activityApi.list({ object_type: 'property', object_id: viewing!.id, action: 'update_property', per_page: 50 }),
    enabled: !!viewing && isAdmin,
  })
  const propertyHistory: ActivityLog[] = propertyHistoryData?.data ?? []
  const propertyHistoryCount = parseInt(propertyHistoryData?.headers?.['x-wp-total'] ?? '0')

  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<FormData>()
  const syncToCustomer = watch('sync_to_customer')
  const custDemandType = watch('cust_demand_type')
  const custFinanceOptions = custDemandType === 'rent' ? CUSTOMER_FINANCE_RENT_LABELS : CUSTOMER_FINANCE_BUY_LABELS
  const formListingType = watch('listing_type')
  const formUnitNumber = watch('unit_number')
  const commissionSaleType = watch('commission_sale_type')
  const commissionRentType = watch('commission_rent_type')

  // Mã căn phải là duy nhất trong cùng loại hình (bán/cho thuê) — kiểm tra ngay khi nhập để
  // báo trùng sớm, tránh người nhập sau lưu đè lên căn đã có.
  const [unitNumberDupMsg, setUnitNumberDupMsg] = useState<string | null>(null)
  // Mã căn trùng nhưng khác loại hình (1 bên bán, 1 bên cho thuê) không phải lỗi — đây là cùng 1 căn,
  // chỉ báo trước để nhân viên biết lưu sẽ tự gộp thành "Bán và cho thuê" (xem saveMutation.onError).
  const [unitNumberMergeMsg, setUnitNumberMergeMsg] = useState<string | null>(null)
  useEffect(() => {
    const unitNumber = (formUnitNumber || '').trim()
    if (!openForm || !unitNumber) { setUnitNumberDupMsg(null); setUnitNumberMergeMsg(null); return }
    const timer = setTimeout(() => {
      propertiesApi.checkUnitNumber({ unit_number: unitNumber, listing_type: formListingType || 'sale', exclude_id: editing?.id })
        .then(res => {
          setUnitNumberDupMsg(res.data?.duplicate ? res.data.message : null)
          setUnitNumberMergeMsg(!res.data?.duplicate && res.data?.mergeable ? res.data.message : null)
        })
        .catch(() => {})
    }, 400)
    return () => clearTimeout(timer)
  }, [formUnitNumber, formListingType, openForm, editing])

  const buildEditFormValues = (p: Property) => ({
    ...p, ...parseDimensions(p.dimensions), area_gross: p.area_gross, area_net: p.area_net, price: p.price, bedrooms: p.bedrooms, bathrooms: p.bathrooms,
    owner_name: p.owner_name, owner_phone: p.owner_phone, owner_phone_2: p.owner_phone_2, owner_email: p.owner_email, contact_status: p.contact_status,
    owner_notes: p.owner_notes,
    // Đã liên kết khách hàng → mặc định tick sẵn để sửa chủ nhà là cập nhật luôn bên Kho khách hàng.
    sync_to_customer: !!p.owner_customer_id,
    cust_demand_type: p.cust_demand_type || 'buy',
    cust_source_detail: p.owner_customer_id ? p.cust_source_detail : 'Chủ nhà ký gửi',
  })

  // "dim_width"/"dim_length" chỉ tồn tại trên form (UX tách Ngang/Dài) — ghép lại thành 1 chuỗi
  // "dimensions" đúng cột DB hiện có trước khi gửi API, không đổi schema.
  const buildSavePayload = (d: FormData) => {
    const { dim_width, dim_length, ...rest } = d
    const payload: Record<string, unknown> = { ...rest, dimensions: buildDimensions(dim_width, dim_length) }
    // Không tick chuyển sang Kho khách hàng → không gửi các ô khách hàng, backend không đụng tới bds_customers.
    if (!d.sync_to_customer) CUSTOMER_SYNC_FIELDS.forEach(k => { delete payload[k] })
    payload.sync_to_customer = !!d.sync_to_customer
    return payload
  }

  // `files` là FileList SỐNG gắn với DOM input — onChange bên dưới có reset e.target.value='' ngay sau
  // khi gọi hàm này để cho phép chọn lại, việc đó xoá luôn FileList gốc. Phải đọc file ra mảng thường
  // NGAY tại đây (đồng bộ) trước khi setState — nếu để Array.from(files) chạy bên trong updater của
  // setState (bị React hoãn tới lúc render) thì lúc đó FileList đã rỗng, ảnh chọn sau ảnh đầu sẽ mất.
  const addPendingImages = (setter: typeof setPendingPropertyImages, files: FileList) => {
    const staged = Array.from(files).map(file => ({ file, url: URL.createObjectURL(file) }))
    setter(prev => [...prev, ...staged])
  }
  const removePendingImage = (setter: typeof setPendingPropertyImages, index: number) => {
    setter(prev => {
      URL.revokeObjectURL(prev[index].url)
      return prev.filter((_, i) => i !== index)
    })
  }
  const clearPendingImages = () => {
    pendingPropertyImages.forEach(f => URL.revokeObjectURL(f.url))
    pendingDocumentImages.forEach(f => URL.revokeObjectURL(f.url))
    setPendingPropertyImages([]); setPendingDocumentImages([])
  }
  // Chỉ chạy được sau khi đã có id (căn vừa tạo xong, hoặc đã gộp vào căn có sẵn) — upload tuần tự
  // từng ảnh đã chọn tạm trước đó.
  const uploadPendingImages = async (id: number) => {
    for (const { file } of pendingPropertyImages) {
      const fd = new FormData(); fd.append('file', file)
      await propertiesApi.uploadImage(id, fd, 'property')
    }
    for (const { file } of pendingDocumentImages) {
      const fd = new FormData(); fd.append('file', file)
      await propertiesApi.uploadImage(id, fd, 'document')
    }
  }

  // Đang sửa căn có sẵn (đã có id) → upload/xoá thật ngay. Đang tạo căn mới (chưa có id) → chỉ giữ
  // tạm ở state, đẩy lên thật sau khi tạo xong (xem saveMutation).
  const renderInlineImages = (
    label: string, type: 'property' | 'document',
    existing: string[] | null | undefined, pending: StagedImage[], setPending: typeof setPendingPropertyImages
  ) => (
    <div>
      <p className="text-xs font-medium text-gray-600 mb-1.5">{label}</p>
      <div className="flex flex-wrap gap-2 mb-2">
        {editing && (existing ?? []).map(url => (
          <div key={url} className="relative group">
            <img src={url} alt="" className="w-16 h-16 object-cover rounded border border-gray-200" />
            <button
              type="button"
              className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 text-red-500 border border-gray-200 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={() => editing && deleteImageMutation.mutate({ id: editing.id, url, type })}
            >
              <X size={12} />
            </button>
          </div>
        ))}
        {!editing && pending.map((img, i) => (
          <div key={img.url} className="relative group">
            <img src={img.url} alt="" className="w-16 h-16 object-cover rounded border border-gray-200" />
            <button
              type="button"
              className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 text-red-500 border border-gray-200 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={() => removePendingImage(setPending, i)}
            >
              <X size={12} />
            </button>
          </div>
        ))}
        {(editing ? (existing ?? []).length === 0 : pending.length === 0) && (
          <p className="text-xs text-gray-400 py-2">Chưa có ảnh</p>
        )}
      </div>
      <label className="btn-secondary inline-flex items-center gap-1.5 cursor-pointer text-xs px-2.5 py-1.5">
        <ImagePlus size={12} /> Thêm ảnh
        <input
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={e => {
            const files = e.target.files
            if (!files || files.length === 0) return
            if (editing) {
              Array.from(files).forEach(file => uploadImageMutation.mutate({ id: editing.id, file, type }))
            } else {
              addPendingImages(setPending, files)
            }
            e.target.value = ''
          }}
        />
      </label>
    </div>
  )

  const saveMutation = useMutation({
    mutationFn: async (d: FormData) => {
      const payload = buildSavePayload(d)
      if (editing) return propertiesApi.update(editing.id, payload)
      // Căn mới: tạo xong mới có id để đẩy ảnh đã chọn tạm (Ảnh BĐS + Ảnh giấy tờ) lên.
      const created = await propertiesApi.create(payload)
      await uploadPendingImages(created.data.id)
      return created
    },
    onSuccess: (res) => {
      toast.success(editing ? 'Cập nhật thành công!' : 'Thêm mới thành công!')
      if (res?.data?.id) bringToTop(res.data.id)
      else qc.invalidateQueries({ queryKey: ['properties'] })
      const sync = (res?.data as Property | undefined)?.customer_sync
      if (sync) {
        if (sync.status === 'conflict' || sync.status === 'error') toast.error(sync.message, { duration: 6000 })
        else if (sync.status !== 'updated') toast.success(sync.message, { duration: 5000 })
        qc.invalidateQueries({ queryKey: ['customers'] })
      }
      setOpenForm(false); setEditing(null); reset(); setUnitNumberDupMsg(null); setUnitNumberMergeMsg(null)
      setPendingPropertyImages([]); setPendingDocumentImages([])
    },
    onError: (err, variables) => {
      const mergeProperty = getMergeableProperty(err) as Property | null
      if (mergeProperty) {
        toast('Mã căn đã tồn tại ở loại hình khác — đã mở căn đó, kiểm tra rồi bấm Lưu để gộp thành "Bán và cho thuê".', { icon: 'ℹ️', duration: 5000 })
        setEditing(mergeProperty)
        reset({
          ...buildEditFormValues(mergeProperty),
          listing_type: 'both',
          price: mergeProperty.listing_type === 'sale' ? mergeProperty.price : variables.price,
          price_per_sqm: mergeProperty.listing_type === 'sale' ? mergeProperty.price_per_sqm : variables.price_per_sqm,
          commission_sale_type: mergeProperty.listing_type === 'sale' ? mergeProperty.commission_sale_type : variables.commission_sale_type,
          commission_sale_value: mergeProperty.listing_type === 'sale' ? mergeProperty.commission_sale_value : variables.commission_sale_value,
          price_rent: mergeProperty.listing_type === 'rent' ? mergeProperty.price_rent : variables.price_rent,
          commission_rent_type: mergeProperty.listing_type === 'rent' ? mergeProperty.commission_rent_type : variables.commission_rent_type,
          commission_rent_value: mergeProperty.listing_type === 'rent' ? mergeProperty.commission_rent_value : variables.commission_rent_value,
        })
        setUnitNumberDupMsg(null); setUnitNumberMergeMsg(null)
        // Ảnh đã chọn tạm trước khi bị chặn trùng vẫn cần lên đúng căn vừa gộp, không mất trắng.
        if (pendingPropertyImages.length || pendingDocumentImages.length) {
          uploadPendingImages(mergeProperty.id)
            .then(() => { qc.invalidateQueries({ queryKey: ['properties'] }); setPendingPropertyImages([]); setPendingDocumentImages([]) })
            .catch(() => toast.error('Tải ảnh đã chọn lên căn gộp thất bại, vui lòng thêm lại.'))
        }
        return
      }
      toast.error(parseError(err).message || 'Có lỗi xảy ra!')
    },
  })

  // Căn vừa cập nhật được đưa lên đầu danh sách (sắp theo "Cập nhật mới nhất") và nháy sáng vài giây
  // để sale thấy ngay nó nằm đâu. Backend đồng thời gửi thông báo cho mọi người khác.
  const [highlightId, setHighlightId] = useState<number | null>(null)
  useEffect(() => {
    if (!highlightId) return
    const t = setTimeout(() => setHighlightId(null), 4000)
    return () => clearTimeout(t)
  }, [highlightId])
  const bringToTop = (id: number) => {
    setHighlightId(id)
    if (sortBy === 'updated_at:desc') setPage(1)
    qc.invalidateQueries({ queryKey: ['properties'] })
    qc.invalidateQueries({ queryKey: ['price-history', id] })
    qc.invalidateQueries({ queryKey: ['description-history', id] })
    qc.invalidateQueries({ queryKey: ['property-history', id] })
  }

  // Sửa nhanh 1 trường ngay trên bảng (giá bán/giá thuê/mô tả) — không mở popup Sửa.
  const saveInline = async (p: Property, patch: Record<string, unknown>) => {
    try {
      const res = await propertiesApi.update(p.id, patch)
      const updated = res.data as Property
      if (viewing?.id === p.id) setViewing(updated)
      bringToTop(p.id)
      toast.success(sortBy === 'updated_at:desc' ? 'Đã lưu — căn được đưa lên đầu danh sách' : 'Đã lưu')
    } catch (err) {
      toast.error(parseError(err).message || 'Không lưu được, vui lòng thử lại')
      throw err
    }
  }
  // Giá/m² trong dữ liệu = giá bán ÷ diện tích tim tường — sửa giá thì tính lại luôn cho khỏi lệch.
  const savePriceInline = (p: Property, price: number) => saveInline(p, {
    price,
    ...(p.area_gross > 0 ? { price_per_sqm: price ? Math.round(price / p.area_gross) : 0 } : {}),
  })

  // Nhập giá cho loại hình căn chưa có (giá thuê cho căn chỉ Bán, hoặc giá bán cho căn chỉ Cho thuê) →
  // căn thành "Bán và cho thuê". Hỏi lại trước vì việc này đưa căn sang cả giỏ/phân khúc bên kia.
  const confirmSwitchToBoth = (p: Property, kind: 'giá thuê' | 'giá bán') =>
    window.confirm(`Căn ${p.unit_number || p.code} đang chỉ ${p.listing_type === 'sale' ? 'Bán' : 'Cho thuê'}. Nhập ${kind} sẽ chuyển căn thành "Bán và cho thuê". Tiếp tục?`)
  const saveSalePriceCell = async (p: Property, v: number) => {
    if (p.listing_type === 'rent' && v > 0) {
      if (!confirmSwitchToBoth(p, 'giá bán')) return
      return saveInline(p, { listing_type: 'both', price: v, ...(p.area_gross > 0 ? { price_per_sqm: Math.round(v / p.area_gross) } : {}) })
    }
    return savePriceInline(p, v)
  }
  const saveRentPriceCell = async (p: Property, v: number) => {
    if (p.listing_type === 'sale' && v > 0) {
      if (!confirmSwitchToBoth(p, 'giá thuê')) return
      return saveInline(p, { listing_type: 'both', price_rent: v })
    }
    return saveInline(p, { price_rent: v })
  }

  const { data: priceHistoryData } = useQuery({
    queryKey: ['price-history', viewing?.id],
    queryFn: () => propertiesApi.priceHistory(viewing!.id),
    enabled: !!viewing,
  })
  const priceHistory: PriceHistoryItem[] = priceHistoryData?.data ?? []

  const { data: descHistoryData } = useQuery({
    queryKey: ['description-history', viewing?.id],
    queryFn: () => propertiesApi.descriptionHistory(viewing!.id),
    enabled: !!viewing,
  })
  const descHistory: DescriptionHistoryItem[] = descHistoryData?.data ?? []
  const [showDescHistory, setShowDescHistory] = useState(false)
  useEffect(() => { setShowDescHistory(false) }, [viewing?.id])

  const deleteMutation = useMutation({
    mutationFn: (id: number) => propertiesApi.delete(id),
    onSuccess: () => { toast.success('Đã xóa!'); qc.invalidateQueries({ queryKey: ['properties'] }); setDeleteId(null) },
    onError: () => toast.error('Không thể xóa!'),
  })

  const handleEdit = (p: Property) => {
    setEditing(p)
    reset(buildEditFormValues(p))
    setUnitNumberDupMsg(null); setUnitNumberMergeMsg(null); clearPendingImages()
    setOpenForm(true)
  }

  const handleAdd = () => { setEditing(null); reset({ fund_type: 'F0', status: 'available', listing_type: 'sale', commission_sale_type: 'percent', commission_rent_type: 'percent', bedrooms: 0, bathrooms: 0, sync_to_customer: false, cust_demand_type: 'buy', cust_source_detail: 'Chủ nhà ký gửi' }); setUnitNumberDupMsg(null); setUnitNumberMergeMsg(null); clearPendingImages(); setOpenForm(true) }

  const handleCloseForm = () => { setOpenForm(false); setEditing(null); clearPendingImages() }

  // Mở thẳng chi tiết căn khi đến từ thông báo new_property/updated_property
  useEffect(() => {
    const state = location.state as { openPropertyId?: number; filterFundType?: string; filterStatus?: string; filterCreatedToday?: boolean } | null
    if (!state) return
    if (state.openPropertyId) {
      propertiesApi.get(state.openPropertyId).then(res => setViewing(res.data)).catch(() => {})
    }
    if (state.filterFundType !== undefined) { setFilterFundType(state.filterFundType); setPage(1) }
    if (state.filterStatus !== undefined) { setFilterStatus(state.filterStatus); setPage(1) }
    if (state.filterCreatedToday !== undefined) { setFilterCreatedToday(state.filterCreatedToday); setPage(1) }
    navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  // Ảnh BĐS và ảnh giấy tờ/sổ dùng chung 1 modal xem ảnh, chuyển qua lại bằng tab imageTab.
  const activeGalleryImages = imageTab === 'document' ? imageTarget?.documents_images : imageTarget?.images

  // Điều hướng bàn phím cho popup xem ảnh to (lightbox)
  useEffect(() => {
    const images = activeGalleryImages
    if (lightboxIndex === null || !images || images.length === 0) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null)
      if (e.key === 'ArrowLeft') setLightboxIndex(i => ((i ?? 0) - 1 + images.length) % images.length)
      if (e.key === 'ArrowRight') setLightboxIndex(i => ((i ?? 0) + 1) % images.length)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [lightboxIndex, activeGalleryImages])

  return (
    <div className="flex gap-4">
      {/* Sidebar - Projects (ẩn trên mobile, thay bằng ô chọn dự án ngay trong nội dung chính) */}
      <div className={cartMode ? 'hidden' : 'hidden lg:block w-44 shrink-0'}>
        <div className="bds-card">
          <div className="px-3 py-2.5 border-b border-gray-100">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Kho sản phẩm</p>
            <p className="text-xs text-gray-400 mt-0.5">Danh sách dự án</p>
          </div>
          <div className="px-2 py-1">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-2 py-2">DANH SÁCH QUỸ CĂN</p>
            {projects.map(proj => (
              <button
                key={proj.id}
                onClick={() => setFilterProject(filterProject === proj.name ? '' : proj.name)}
                className={`flex items-center justify-between w-full text-left px-2 py-2 rounded text-xs transition-colors ${filterProject === proj.name ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                <span className="flex items-center gap-1">
                  <ChevronRight size={12} className={`transition-transform ${filterProject === proj.name ? 'rotate-90' : ''}`} />
                  {proj.name}
                </span>
                <span className="text-gray-400">{proj.property_count || ''}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 min-w-0">
        <div className="page-header">
          <h1 className="page-title">
            {cartMode ? cartTitle : filterProject ? `Kho sản phẩm - ${filterProject}` : 'Kho sản phẩm'}
          </h1>
          {cartMode ? headerAction : (
            <button className="btn-primary" onClick={handleAdd}>
              <Plus size={16} /> Thêm mới
            </button>
          )}
        </div>
        {cartMode && (
          <p className="text-sm text-gray-500 mb-3">Giỏ hàng cá nhân của bạn — hiển thị đầy đủ như Kho sản phẩm, cập nhật nhanh ngay trên bảng được. Bấm icon giỏ hàng ở Kho sản phẩm để thêm căn.</p>
        )}

        {/* Chọn dự án (thay cho sidebar, chỉ hiện trên mobile) */}
        <select className={cartMode ? 'hidden' : 'input w-full mb-3 lg:hidden'} value={filterProject} onChange={e => setFilterProject(e.target.value)}>
          <option value="">Tất cả dự án</option>
          {projects.map(proj => <option key={proj.id} value={proj.name}>{proj.name}{proj.property_count ? ` (${proj.property_count})` : ''}</option>)}
        </select>

        {/* Bán / Cho thuê */}
        <div className={`tab-nav overflow-x-auto flex-nowrap scrollbar-none ${cartMode ? '!hidden' : ''}`}>
          <button className={`tab-item shrink-0 ${filterListingType === '' ? 'active' : ''}`} onClick={() => { setFilterListingType(''); setFilterPriceRange(null); setAdvPriceMin(undefined); setAdvPriceMax(undefined); setPage(1) }}>
            Tất cả
          </button>
          {canSeeSaleTab && (
            <button
              className={`tab-item shrink-0 relative ${filterListingType === 'sale' ? 'active' : ''}`}
              onClick={() => { setFilterListingType('sale'); setFilterPriceRange(null); setAdvPriceMin(undefined); setAdvPriceMax(undefined); setPage(1); if (updatedTodaySale > 0) markUpdatedSeenMutation.mutate('sale') }}
            >
              Bán
              {updatedTodaySale > 0 && (
                <span className="absolute top-0 -right-2 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                  {updatedTodaySale > 9 ? '9+' : updatedTodaySale}
                </span>
              )}
            </button>
          )}
          {canSeeRentTab && (
            <button
              className={`tab-item shrink-0 relative ${filterListingType === 'rent' ? 'active' : ''}`}
              onClick={() => { setFilterListingType('rent'); setFilterPriceRange(null); setAdvPriceMin(undefined); setAdvPriceMax(undefined); setPage(1); if (updatedTodayRent > 0) markUpdatedSeenMutation.mutate('rent') }}
            >
              Cho thuê
              {updatedTodayRent > 0 && (
                <span className="absolute top-0 -right-2 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                  {updatedTodayRent > 9 ? '9+' : updatedTodayRent}
                </span>
              )}
            </button>
          )}
          <button className={`tab-item shrink-0 ${filterListingType === 'both' ? 'active' : ''}`} onClick={() => { setFilterListingType('both'); setFilterPriceRange(null); setAdvPriceMin(undefined); setAdvPriceMax(undefined); setPage(1) }}>
            Bán và cho thuê
          </button>
        </div>

        {/* Type tabs */}
        <div className="tab-nav overflow-x-auto flex-nowrap scrollbar-none">
          <button className={`tab-item shrink-0 ${typeTab === 'all' ? 'active' : ''}`} onClick={() => setTypeTab('all')}>
            Tất cả <span className="ml-1 text-gray-400">{total}</span>
          </button>
          {PROPERTY_TYPES.slice(0, 6).map(t => (
            <button key={t} className={`tab-item shrink-0 ${typeTab === t ? 'active' : ''}`} onClick={() => setTypeTab(typeTab === t ? 'all' : t)}>
              {t}
            </button>
          ))}
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className="input pl-9 w-48" placeholder="Tìm kiếm" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className="input pl-9 w-48" placeholder="Tìm tên/SĐT chủ nhà" value={filterOwnerPhone} onChange={e => { setFilterOwnerPhone(e.target.value); setPage(1) }} />
          </div>
          <select className="input w-44 shrink-0" value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1) }}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(PROPERTY_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="input w-44 shrink-0" value={filterContactStatus} onChange={e => { setFilterContactStatus(e.target.value); setPage(1) }}>
            <option value="">Tất cả trạng thái liên hệ</option>
            {Object.entries(CONTACT_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="input w-40 shrink-0" value={filterFundType} onChange={e => { setFilterFundType(e.target.value); setPage(1) }}>
            <option value="">Tất cả quỹ căn</option>
            <option value="F0">Quỹ sơ cấp (F0)</option>
            <option value="F1">Quỹ thứ cấp (F1)</option>
          </select>
          {filterCreatedToday && (
            <button
              className="filter-chip active gap-1"
              onClick={() => { setFilterCreatedToday(false); setPage(1) }}
              title="Bỏ lọc sản phẩm mới hôm nay"
            >
              Mới hôm nay ✕
            </button>
          )}
          <select className="input w-48 shrink-0 ml-auto" value={sortBy} onChange={e => { setSortBy(e.target.value); setPage(1) }}>
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button
            className={`btn-secondary ${advFilterCount > 0 ? '!border-brand !text-brand' : ''}`}
            onClick={() => setOpenAdvFilter(true)}
          >
            <SlidersHorizontal size={14} /> Bộ lọc nâng cao
            {advFilterCount > 0 && <span className="badge-blue ml-1">{advFilterCount}</span>}
          </button>
        </div>

        {/* Quick filters: Giá / Diện tích / View */}
        <div className="bds-card flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2.5 mb-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-gray-400 shrink-0">Giá:</span>
            {activePriceRanges.map((r, i) => (
              <button
                key={r.label}
                className={`filter-chip ${filterPriceRange === i ? 'active' : ''}`}
                onClick={() => { setFilterPriceRange(filterPriceRange === i ? null : i); setPage(1) }}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="w-px h-4 bg-gray-200 hidden sm:block" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-gray-400 shrink-0">Diện tích:</span>
            {AREA_RANGES.map((r, i) => (
              <button
                key={r.label}
                className={`filter-chip ${filterAreaRange === i ? 'active' : ''}`}
                onClick={() => { setFilterAreaRange(filterAreaRange === i ? null : i); setPage(1) }}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="w-px h-4 bg-gray-200 hidden sm:block" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-gray-400 shrink-0">View:</span>
            {VIEWS.map(v => (
              <button
                key={v}
                className={`filter-chip ${filterView === v ? 'active' : ''}`}
                onClick={() => { setFilterView(filterView === v ? '' : v); setPage(1) }}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Table (desktop) */}
        <div className="hidden lg:block bds-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Mã tin', 'Chủ nhà', 'Mã căn', 'Giá bán', 'Giá thuê', 'Tòa', 'Phân khu', 'Đường', 'Trạng thái', 'Diện tích', 'Loại BĐS', 'Nội thất', 'Hướng cửa', 'Phân loại', 'Mô tả', 'Thời gian', 'NV cập nhật', 'Thao tác'].map(h => (
                    <th key={h} className="table-header-compact">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr><td colSpan={18}><LoadingState /></td></tr>
                ) : properties.length === 0 ? (
                  <tr><td colSpan={18}><EmptyState message={cartMode ? 'Giỏ hàng trống — bấm icon giỏ hàng ở Kho sản phẩm để thêm căn' : undefined} /></td></tr>
                ) : properties.map(p => (
                  <tr key={p.id} className={`table-row cursor-pointer transition-colors duration-700 ${highlightId === p.id ? '!bg-yellow-100' : p.tag === 'exclusive' ? 'bg-red-50/60' : ''}`} onClick={() => setViewing(p)}>
                    <td className="table-cell-compact text-gray-500 max-w-[70px] truncate">{p.code || '-'}</td>
                    <td className="table-cell-compact max-w-[110px]">
                      {p.owner_name ? (
                        <div>
                          <p className="font-medium text-gray-800 truncate">{p.owner_name}</p>
                          <p className="text-gray-500"><MaskedPhone phone={p.owner_phone} /></p>
                          {p.contact_status && (
                            <p className="text-orange-500 mt-0.5 truncate">{CONTACT_STATUS_LABELS[p.contact_status] ?? p.contact_status}</p>
                          )}
                        </div>
                      ) : <span className="text-gray-400">-</span>}
                    </td>
                    <td className="table-cell-compact max-w-[110px]">
                      <div className="flex items-center gap-1">
                        <Link2 size={11} className="text-blue-400 cursor-pointer shrink-0" />
                        <span className="font-medium text-blue-600 cursor-pointer hover:underline truncate" onClick={() => setViewing(p)}>
                          {p.unit_number || p.code || `#${p.id}`}
                        </span>
                      </div>
                      {p.tag === 'exclusive' && (
                        <span className="inline-flex items-center gap-0.5 bg-red-600 text-white text-[9px] font-bold px-1 py-0.5 rounded shrink-0 mt-1" title="Độc quyền">
                          <Crown size={9} className="fill-yellow-300 text-yellow-300" /> ĐỘC QUYỀN
                        </span>
                      )}
                      <div className="flex items-center gap-1 mt-1">
                        {p.images && p.images.length > 0 && (
                          <img src={p.images[0]} alt="" className="w-6 h-6 rounded object-cover border border-gray-200 cursor-pointer shrink-0" onClick={e => { e.stopPropagation(); setImageTab('property'); setImageTarget(p) }} />
                        )}
                        <button className="text-blue-500 hover:underline flex items-center gap-1 shrink-0" onClick={e => { e.stopPropagation(); setImageTab('property'); setImageTarget(p) }}>
                          {p.images && p.images.length > 0 ? `${p.images.length} ảnh` : <ImagePlus size={11} />}
                        </button>
                      </div>
                    </td>
                    <td className="table-cell-compact">
                      <InlineMoney
                        value={p.listing_type === 'rent' ? 0 : p.price}
                        defaultUnit="ty"
                        onSave={v => saveSalePriceCell(p, v)}
                        display={p.listing_type === 'rent' ? <span className="text-gray-400">-</span> : <>
                          <p className="font-medium">{formatMoneyPrecise(p.price)}</p>
                          <PriceTrend current={p.price} prev={p.price_prev} changedAt={p.price_changed_at} changedBy={p.price_changed_by_name} />
                          {!!p.price_per_sqm && <p className="text-gray-500">{formatCurrency(p.price_per_sqm)}/m²</p>}
                        </>}
                      />
                    </td>
                    <td className="table-cell-compact">
                      <InlineMoney
                        value={p.listing_type === 'sale' ? 0 : p.price_rent}
                        defaultUnit="trieu"
                        onSave={v => saveRentPriceCell(p, v)}
                        display={p.listing_type === 'sale' ? <span className="text-gray-400">-</span> : <>
                          <p className="font-medium">{p.price_rent ? `${formatMoneyPrecise(p.price_rent)}/tháng` : '--'}</p>
                          <PriceTrend current={p.price_rent} prev={p.price_rent_prev} changedAt={p.price_rent_changed_at} changedBy={p.price_rent_changed_by_name} suffix="/tháng" />
                        </>}
                      />
                    </td>
                    <td className="table-cell-compact">
                      <InlineInput value={p.block} placeholder="VD: LD3" onSave={v => saveInline(p, { block: v })}
                        display={<p className="max-w-[60px] truncate">{p.block || '-'}</p>} />
                    </td>
                    <td className="table-cell-compact">
                      <InlineSelect value={p.zone} options={zoneOptions.map(z => ({ value: z, label: z }))} emptyLabel="-- Chưa chọn --"
                        onSave={v => saveInline(p, { zone: v })}
                        display={<p className="max-w-[80px] truncate">{p.zone || '-'}</p>} />
                    </td>
                    <td className="table-cell-compact text-gray-500">
                      <InlineSelect value={p.road} options={roadOptions.map(r => ({ value: r, label: r }))} emptyLabel="-- Chưa chọn --"
                        onSave={v => saveInline(p, { road: v })}
                        display={<p className="max-w-[80px] truncate">{p.road || '-'}</p>} />
                    </td>
                    <td className="table-cell-compact">
                      <Badge
                        label={getPropertyStatusLabel(p.status, p.listing_type)}
                        color={PROPERTY_STATUS_COLORS[p.status] as never ?? 'gray'}
                        dot
                      />
                    </td>
                    <td className="table-cell-compact text-center">
                      <p>{p.dimensions || '--'}</p>
                      <p className="text-gray-500">{formatArea(p.area_gross)} / {formatArea(p.area_net)}</p>
                    </td>
                    <td className="table-cell-compact max-w-[70px] truncate">{p.property_type || '-'}</td>
                    <td className="table-cell-compact text-gray-500">
                      <InlineSelect value={p.standard} options={STANDARD_OPTIONS} emptyLabel="-- Chưa chọn --"
                        onSave={v => saveInline(p, { standard: v })}
                        display={<p className="max-w-[80px] truncate">{STANDARD_OPTIONS.find(o => o.value === p.standard)?.label || p.standard || '-'}</p>} />
                    </td>
                    <td className="table-cell-compact">
                      <InlineSelect value={p.direction} options={DIRECTIONS.map(d => ({ value: d, label: d }))} emptyLabel="-- Chưa chọn --"
                        onSave={v => saveInline(p, { direction: v })}
                        display={<p className="max-w-[60px] truncate">{p.direction || '-'}</p>} />
                    </td>
                    <td className="table-cell-compact">
                      <InlineSelect value={p.tag} options={Object.entries(PROPERTY_TAG_LABELS).map(([value, label]) => ({ value, label }))}
                        onSave={v => saveInline(p, { tag: v })}
                        display={p.tag ? <Badge label={PROPERTY_TAG_LABELS[p.tag] ?? p.tag} color={p.tag === 'exclusive' ? 'red' as never : 'gray' as never} /> : <span>-</span>} />
                    </td>
                    <td className="table-cell-compact text-gray-500 max-w-[280px]">
                      <InlineText
                        value={p.description}
                        placeholder="Mô tả chi tiết..."
                        onSave={v => saveInline(p, { description: v })}
                        display={<>
                          <p className="max-w-[140px] truncate">{p.description || '-'}</p>
                          {p.description_changed_at && (
                            <p className="flex items-center gap-1 text-[10px] text-gray-400 whitespace-nowrap" title="Người sửa mô tả gần nhất — mở chi tiết căn để xem các bản cũ">
                              <Pencil size={9} /> {p.description_changed_by_name || '--'} · {formatDate(p.description_changed_at)} {formatTime(p.description_changed_at)}
                            </p>
                          )}
                        </>}
                      />
                    </td>
                    <td className="table-cell-compact text-gray-500">
                      <p>{formatDate(p.updated_at)}</p>
                      <p className="text-gray-400">{formatTime(p.updated_at)}</p>
                    </td>
                    <td className="table-cell-compact text-gray-500 max-w-[70px] truncate">{p.updated_by_name || '-'}</td>
                    <td className="table-cell-compact whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button className="text-blue-500 hover:underline" onClick={e => { e.stopPropagation(); handleEdit(p) }}>Sửa</button>
                        {cartMode ? (
                          <button className="text-red-500 hover:underline" title="Bỏ căn khỏi giỏ hàng của bạn (không xoá căn khỏi kho)" disabled={removeFromCartMutation.isPending} onClick={e => { e.stopPropagation(); removeFromCartMutation.mutate(p) }}>Bỏ khỏi giỏ</button>
                        ) : <>
                        <button
                          className={cartPropertyIds.has(p.id) ? 'text-brand' : 'text-gray-500 hover:text-gray-700'}
                          title={cartPropertyIds.has(p.id) ? 'Đã có trong giỏ hàng của bạn' : 'Thêm vào giỏ hàng của bạn'}
                          disabled={addToCartMutation.isPending}
                          onClick={e => { e.stopPropagation(); addToCartMutation.mutate(p) }}
                        >
                          <ShoppingCart size={13} fill={cartPropertyIds.has(p.id) ? 'currentColor' : 'none'} />
                        </button>
                        {isAdmin && <button className="text-red-500 hover:underline" onClick={e => { e.stopPropagation(); setDeleteId(p.id) }}>Xóa</button>}
                        </>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} total={total} perPage={20} onChange={setPage} />
        </div>

        {/* Card list (mobile) — thay bảng bằng thẻ dọc, chạm để xem chi tiết giống click dòng bảng */}
        <div className="lg:hidden space-y-2">
          {isLoading ? (
            <div className="bds-card"><LoadingState /></div>
          ) : properties.length === 0 ? (
            <div className="bds-card"><EmptyState message={cartMode ? 'Giỏ hàng trống — bấm icon giỏ hàng ở Kho sản phẩm để thêm căn' : undefined} /></div>
          ) : properties.map(p => (
            <div
              key={p.id}
              className={`bds-card p-3 cursor-pointer transition-colors duration-700 ${highlightId === p.id ? '!bg-yellow-100' : p.tag === 'exclusive' ? 'bg-red-50/60' : ''}`}
              onClick={() => setViewing(p)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-gray-400">{p.code || '-'}</span>
                    {p.tag === 'exclusive' && (
                      <span className="inline-flex items-center gap-0.5 bg-red-600 text-white text-[9px] font-bold px-1 py-0.5 rounded" title="Độc quyền">
                        <Crown size={9} className="fill-yellow-300 text-yellow-300" /> ĐỘC QUYỀN
                      </span>
                    )}
                  </div>
                  <p className="font-medium text-blue-600 flex items-center gap-1 truncate">
                    <Link2 size={12} className="text-blue-400 shrink-0" />
                    {p.unit_number || p.code || `#${p.id}`}
                  </p>
                </div>
                <Badge
                  label={getPropertyStatusLabel(p.status, p.listing_type)}
                  color={PROPERTY_STATUS_COLORS[p.status] as never ?? 'gray'}
                  dot
                />
              </div>

              <div className="flex items-center gap-3 mt-2">
                {p.images && p.images.length > 0 && (
                  <img
                    src={p.images[0]} alt=""
                    className="w-12 h-12 rounded object-cover border border-gray-200 cursor-pointer shrink-0"
                    onClick={e => { e.stopPropagation(); setImageTab('property'); setImageTarget(p) }}
                  />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-gray-800 text-sm">
                    {formatCurrency(p.price)}{p.price_rent ? ` · ${formatCurrency(p.price_rent)}/tháng` : ''}
                  </p>
                  {p.listing_type !== 'rent' && <PriceTrend current={p.price} prev={p.price_prev} changedAt={p.price_changed_at} changedBy={p.price_changed_by_name} />}
                  {p.listing_type !== 'sale' && <PriceTrend current={p.price_rent} prev={p.price_rent_prev} changedAt={p.price_rent_changed_at} changedBy={p.price_rent_changed_by_name} suffix="/tháng" />}
                  <p className="text-xs text-gray-500 truncate">
                    {[p.block, p.zone, p.road].filter(Boolean).join(' · ') || '--'} · {formatArea(p.area_gross)}
                  </p>
                </div>
              </div>

              {p.owner_name && (
                <p className="text-xs text-gray-500 mt-1.5 truncate">
                  {p.owner_name} · <MaskedPhone phone={p.owner_phone} />
                </p>
              )}

              <div className="flex items-center gap-4 mt-2 pt-2 border-t border-gray-100 text-xs">
                <button className="text-blue-500 hover:underline" onClick={e => { e.stopPropagation(); handleEdit(p) }}>Sửa</button>
                {cartMode ? (
                  <button className="text-red-500 hover:underline" disabled={removeFromCartMutation.isPending} onClick={e => { e.stopPropagation(); removeFromCartMutation.mutate(p) }}>Bỏ khỏi giỏ</button>
                ) : <>
                <button
                  className={`hover:underline flex items-center gap-1 ${cartPropertyIds.has(p.id) ? 'text-brand' : 'text-gray-500'}`}
                  disabled={addToCartMutation.isPending}
                  onClick={e => { e.stopPropagation(); addToCartMutation.mutate(p) }}
                >
                  <ShoppingCart size={12} fill={cartPropertyIds.has(p.id) ? 'currentColor' : 'none'} /> {cartPropertyIds.has(p.id) ? 'Đã trong giỏ' : 'Thêm vào giỏ'}
                </button>
                {isAdmin && <button className="text-red-500 hover:underline" onClick={e => { e.stopPropagation(); setDeleteId(p.id) }}>Xóa</button>}
                </>}
              </div>
            </div>
          ))}
          <div className="bds-card p-2">
            <Pagination page={page} totalPages={totalPages} total={total} perPage={20} onChange={setPage} />
          </div>
        </div>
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
        {renderRangeFilterSection('Giá theo bảng giá', 'VNĐ', activePriceRanges, advPriceMin, advPriceMax, setAdvPriceMin, setAdvPriceMax, priceSectionOpen, setPriceSectionOpen)}
        {renderRangeFilterSection('Diện tích đất', 'm²', ADV_AREA_RANGES, advAreaMin, advAreaMax, setAdvAreaMin, setAdvAreaMax, areaSectionOpen, setAreaSectionOpen)}
        {renderAdvFilterSection('Dự án', 'project_name', projects.map(p => ({ value: p.name, label: p.name })))}
        <SearchableFilterSection title="Tòa" selected={advFilters.block} options={blockOptions} onToggle={v => toggleAdvFilter('block', v)} />
        <SearchableFilterSection title="Phân khu" selected={advFilters.zone} options={zoneOptions} onToggle={v => toggleAdvFilter('zone', v)} />
        <SearchableFilterSection title="Đường" selected={advFilters.road} options={roadOptions} onToggle={v => toggleAdvFilter('road', v)} />
        {renderAdvFilterSection('Nội thất', 'standard', STANDARD_OPTIONS)}
        {renderAdvFilterSection('Phân loại', 'tag', Object.entries(PROPERTY_TAG_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Trạng thái liên hệ', 'contact_status', Object.entries(CONTACT_STATUS_LABELS).map(([value, label]) => ({ value, label })))}
        {renderAdvFilterSection('Hướng cửa', 'direction', DIRECTIONS.map(d => ({ value: d, label: d })))}
        {renderAdvFilterSection('Hướng ban công', 'balcony_direction', DIRECTIONS.map(d => ({ value: d, label: d })))}
        {renderAdvFilterSection('Số phòng ngủ', 'bedrooms', ROOM_COUNT_OPTIONS.map(n => ({ value: n, label: `${n} PN` })))}
        {renderAdvFilterSection('Số toilet', 'bathrooms', ROOM_COUNT_OPTIONS.map(n => ({ value: n, label: `${n} toilet` })))}
        {renderAdvFilterSection('NV cập nhật', 'updated_by', staffUsers.map(u => ({ value: String(u.id), label: u.display_name })))}
      </Drawer>

      {/* Form Modal */}
      <Modal
        open={openForm}
        onClose={handleCloseForm}
        title={editing ? 'Cập nhật nhà bán' : 'Thêm mới nhà bán'}
        size="2xl"
        footer={
          <>
            <button className="btn-secondary" onClick={handleCloseForm}>Hủy</button>
            <button className="btn-primary" onClick={handleSubmit(d => saveMutation.mutate(d))} disabled={saveMutation.isPending || !!unitNumberDupMsg}>
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu'}
            </button>
          </>
        }
      >
        <form className="form-grid-compact" onSubmit={e => e.preventDefault()}>
          <div className="form-full-compact form-section-header">Thông tin chung</div>
          <div>
            <label className="label">Mã tin</label>
            <input className="input bg-gray-50 text-gray-500" value={editing?.code || 'Tự động cấp sau khi lưu'} disabled readOnly />
          </div>
          <div>
            <label className="label">Loại tin</label>
            <select className="input" {...register('listing_type')}>
              {Object.entries(LISTING_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Loại BĐS</label>
            <select className="input" {...register('property_type')}>
              <option value="">-- Chọn loại --</option>
              {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Dự án</label>
            <select className="input" {...register('project_name')}>
              <option value="">-- Chọn dự án --</option>
              {projects.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Mã căn</label>
            <input className={`input ${unitNumberDupMsg ? 'border-red-500' : ''}`} {...register('unit_number')} placeholder="VD: LD31107" />
            {unitNumberDupMsg && <p className="text-red-500 text-xs mt-1">{unitNumberDupMsg}</p>}
            {unitNumberMergeMsg && <p className="text-blue-500 text-xs mt-1">{unitNumberMergeMsg}</p>}
          </div>
          <div>
            <label className="label">Phân khu</label>
            <select className="input" {...register('zone')}>
              <option value="">-- Chọn phân khu --</option>
              {zones.map(z => <option key={z.id} value={z.name}>{z.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tòa</label>
            <input className="input" {...register('block')} placeholder="VD: LD3, A1" />
          </div>
          <div>
            <label className="label">Đường</label>
            <select className="input" {...register('road')}>
              <option value="">-- Chọn đường --</option>
              {roads.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tầng</label>
            <input className="input" {...register('floor')} placeholder="VD: 11" />
          </div>

          <div className="form-full-compact form-section-header">Thông số - Diện tích</div>
          <div>
            <label className="label">Ngang (m)</label>
            <input className="input" type="number" step="0.1" {...register('dim_width', { valueAsNumber: true })} placeholder="5" />
          </div>
          <div>
            <label className="label">Dài (m)</label>
            <input className="input" type="number" step="0.1" {...register('dim_length', { valueAsNumber: true })} placeholder="20" />
          </div>
          <div>
            <label className="label">DT tim tường / đất (m²)</label>
            <input className="input" type="number" step="0.1" {...register('area_gross', { valueAsNumber: true })} placeholder="96.5" />
          </div>
          <div>
            <label className="label">DT thông thủy / sàn (m²)</label>
            <input className="input" type="number" step="0.1" {...register('area_net', { valueAsNumber: true })} placeholder="90.3" />
          </div>
          <div>
            <label className="label">Số phòng ngủ</label>
            <input className="input" type="number" min="0" {...register('bedrooms', { valueAsNumber: true })} />
          </div>
          <div>
            <label className="label">Số toilet</label>
            <input className="input" type="number" min="0" {...register('bathrooms', { valueAsNumber: true })} />
          </div>
          <div>
            <label className="label">Hướng cửa</label>
            <select className="input" {...register('direction')}>
              <option value="">-- Chọn hướng --</option>
              {DIRECTIONS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Hướng ban công</label>
            <select className="input" {...register('balcony_direction')}>
              <option value="">-- Chọn hướng --</option>
              {DIRECTIONS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Nội thất</label>
            <select className="input" {...register('standard')}>
              <option value="">-- Chọn tình trạng --</option>
              {STANDARD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">View</label>
            <select className="input" {...register('view_type')}>
              <option value="">-- Chọn view --</option>
              {VIEWS.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>

          <div className="form-full-compact form-section-header">Tài chính - Pháp lý</div>
          {formListingType !== 'rent' && (
            <>
              <div>
                <label className="label">Giá bán (VNĐ)</label>
                <input className="input" type="number" {...register('price', { valueAsNumber: true })} placeholder="0" />
              </div>
              <div>
                <label className="label">Giá / m² (VNĐ)</label>
                <input className="input" type="number" {...register('price_per_sqm', { valueAsNumber: true })} placeholder="0" />
              </div>
            </>
          )}
          {formListingType !== 'sale' && (
            <div>
              <label className="label">Giá thuê (VNĐ/tháng)</label>
              <input className="input" type="number" {...register('price_rent', { valueAsNumber: true })} placeholder="0" />
            </div>
          )}
          {formListingType !== 'rent' && (
            <>
              <div>
                <label className="label">Loại hoa hồng bán</label>
                <select className="input" {...register('commission_sale_type')}>
                  {Object.entries(COMMISSION_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Hoa hồng bán {commissionSaleType === 'fixed' ? '(VNĐ)' : '(%)'}</label>
                <input className="input" type="number" step={commissionSaleType === 'fixed' ? 1000 : 0.1} {...register('commission_sale_value', { valueAsNumber: true })} placeholder="0" />
              </div>
            </>
          )}
          {formListingType !== 'sale' && (
            <>
              <div>
                <label className="label">Loại hoa hồng cho thuê</label>
                <select className="input" {...register('commission_rent_type')}>
                  {Object.entries(COMMISSION_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Hoa hồng cho thuê {commissionRentType === 'fixed' ? '(VNĐ)' : '(%)'}</label>
                <input className="input" type="number" step={commissionRentType === 'fixed' ? 1000 : 0.1} {...register('commission_rent_value', { valueAsNumber: true })} placeholder="0" />
              </div>
            </>
          )}
          <div>
            <label className="label">Pháp lý</label>
            <select className="input" {...register('legal_status')}>
              <option value="">-- Chọn pháp lý --</option>
              {Object.entries(LEGAL_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Phân loại</label>
            <select className="input" {...register('tag')}>
              <option value="">-- Không --</option>
              {Object.entries(PROPERTY_TAG_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Trạng thái BĐS</label>
            <select className="input" {...register('status')}>
              {Object.entries(PROPERTY_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Loại quỹ</label>
            <select className="input" {...register('fund_type')}>
              <option value="F0">F0</option>
              <option value="F1">F1</option>
            </select>
          </div>

          <div className="form-full-compact form-section-header">Mô tả</div>
          <div className="form-full-compact">
            <textarea className="input" rows={3} {...register('description')} placeholder="Mô tả chi tiết..." />
          </div>

          <div className="form-full-compact form-section-header">Hình ảnh / Video</div>
          <div className="form-full-compact grid grid-cols-1 sm:grid-cols-2 gap-4">
            {renderInlineImages('Ảnh BĐS', 'property', editing?.images, pendingPropertyImages, setPendingPropertyImages)}
            {renderInlineImages('Ảnh giấy tờ / Sổ', 'document', editing?.documents_images, pendingDocumentImages, setPendingDocumentImages)}
          </div>

          <div className="form-full-compact form-section-header">Thông tin chủ nhà</div>
          <div>
            <label className="label">Tên chủ nhà</label>
            <input className="input" {...register('owner_name', {
              validate: (v, values) => !values.sync_to_customer || !!(v || '').trim() || 'Nhập tên chủ nhà để chuyển sang Kho khách hàng',
            })} placeholder="VD: Anh Bình" />
            {errors.owner_name && <p className="text-red-500 text-xs mt-1">{errors.owner_name.message}</p>}
          </div>
          <div>
            <label className="label">Số điện thoại</label>
            <input className="input" {...register('owner_phone')} />
          </div>
          <div>
            <label className="label">SĐT phụ</label>
            <input className="input" {...register('owner_phone_2')} />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" {...register('owner_email')} placeholder="VD: chunha@email.com" />
          </div>
          <div>
            <label className="label">Trạng thái liên hệ</label>
            <select className="input" {...register('contact_status')}>
              <option value="">-- Chưa liên hệ --</option>
              {Object.entries(CONTACT_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="form-full-compact">
            <label className="label">Ghi chú chủ nhà</label>
            <textarea className="input" rows={2} {...register('owner_notes')} placeholder="VD: Chủ cần bán gấp" />
          </div>

          {/* Chủ nhà là khách đầu tư (vừa bán vừa có thể mua tiếp) → đẩy sang Kho khách hàng, khỏi nhập lại.
              Tên/SĐT/email lấy từ các ô chủ nhà ở trên; khối dưới chỉ nhập những trường riêng của khách hàng. */}
          <div className="form-full-compact rounded-lg border border-blue-200 bg-blue-50/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-600" {...register('sync_to_customer')} />
                <span>
                  <span className="block text-sm font-medium text-gray-800">
                    {editing?.owner_customer_id ? 'Cập nhật luôn thông tin bên Kho khách hàng' : 'Chủ nhà là khách tiềm năng — chuyển sang Kho khách hàng'}
                  </span>
                  <span className="block text-xs text-gray-500">
                    Tên, SĐT, email lấy từ thông tin chủ nhà ở trên. Nếu SĐT đã có trong Kho khách hàng thì tự liên kết vào khách đó, không tạo trùng.
                  </span>
                </span>
              </label>
              {editing?.owner_customer_id && (
                <Badge label={`Đã có trong Kho KH${editing.owner_customer_code ? ` · Mã ${editing.owner_customer_code}` : ''} · ${editing.owner_customer_name}`} color="green" />
              )}
            </div>

            {syncToCustomer && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-3 pt-3 border-t border-blue-200">
                <div>
                  <label className="label">Nhu cầu</label>
                  <select className="input" {...register('cust_demand_type', { onChange: () => setValue('cust_finance_type', '') })}>
                    {Object.entries(CUSTOMER_DEMAND_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Loại khách</label>
                  <select className="input" {...register('cust_customer_type')}>
                    <option value="">-- Không rõ --</option>
                    {Object.entries(CUSTOMER_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Tài chính {custDemandType === 'rent' ? '(thuê)' : '(mua)'}</label>
                  <select className="input" {...register('cust_finance_type')}>
                    <option value="">-- Chưa rõ --</option>
                    {Object.entries(custFinanceOptions).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Phân loại ưu tiên</label>
                  <select className="input" {...register('cust_classification')}>
                    <option value="">-- Không --</option>
                    {Object.entries(LEAD_CLASSIFICATION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Nguồn chi tiết</label>
                  <select className="input" {...register('cust_source_detail')}>
                    <option value="">-- Chọn nguồn --</option>
                    {CUSTOMER_SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Phân khu quan tâm</label>
                  <input className="input" {...register('cust_zone_preference')} placeholder="VD: Phân khu The Rainbow" />
                </div>
                <div>
                  <label className="label">Loại BĐS quan tâm</label>
                  <select className="input" {...register('cust_property_type_interest')}>
                    <option value="">-- Không rõ --</option>
                    {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Diện tích quan tâm</label>
                  <input className="input" {...register('cust_area_interest')} placeholder="VD: 80-120m²" />
                </div>
                <div>
                  <label className="label">Hướng quan tâm</label>
                  <select className="input" {...register('cust_direction_interest')}>
                    <option value="">-- Không rõ --</option>
                    {DIRECTIONS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="form-full-compact form-section-header">Giao diện đăng lên web</div>
          <div>
            <label className="label">Tiêu đề <span className="text-red-500">*</span></label>
            <input className="input" {...register('title', { required: true })} placeholder="Tên căn hộ" />
            {errors.title && <p className="text-red-500 text-xs mt-1">Bắt buộc nhập</p>}
          </div>
          <div>
            <label className="label">SĐT / Tên sale</label>
            <input className="input" {...register('sale_contact')} placeholder="VD: 0909xxxxxx - Anh Tuấn" />
          </div>
          <div className="form-full-compact">
            <label className="label">Mô tả / Nội dung tin đăng</label>
            <textarea className="input" rows={3} {...register('web_description')} placeholder="Nội dung tin đăng lên web..." />
          </div>
          <div className="form-full-compact">
            <label className="label">Video / Link video Youtube, Tiktok...</label>
            <input className="input" {...register('video_url')} placeholder="https://..." />
          </div>
          <p className="form-full-compact text-xs text-gray-400 -mt-2">Hình ảnh đăng web dùng chung với Ảnh BĐS ở mục Hình ảnh/Video phía trên.</p>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        loading={deleteMutation.isPending}
        message="Bạn có chắc muốn xóa nhà bán này? Hành động không thể hoàn tác."
      />

      {/* Image Modal */}
      <Modal
        open={!!imageTarget}
        onClose={() => { setImageTarget(null); setLightboxIndex(null) }}
        title={`Ảnh căn ${imageTarget?.unit_number || imageTarget?.code || ''}`}
        size="md"
      >
        <div className="tab-nav mb-3">
          <button className={`tab-item ${imageTab === 'property' ? 'active' : ''}`} onClick={() => { setImageTab('property'); setLightboxIndex(null) }}>
            Ảnh BĐS ({imageTarget?.images?.length ?? 0})
          </button>
          <button className={`tab-item ${imageTab === 'document' ? 'active' : ''}`} onClick={() => { setImageTab('document'); setLightboxIndex(null) }}>
            Ảnh giấy tờ / Sổ ({imageTarget?.documents_images?.length ?? 0})
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
          {(activeGalleryImages ?? []).map((url, i) => (
            <div key={i} className="relative group">
              <img
                src={url}
                alt=""
                className="w-full h-24 object-cover rounded-lg border border-gray-200 cursor-pointer"
                onClick={() => setLightboxIndex(i)}
              />
              <button
                className="absolute top-1 right-1 bg-white/90 rounded-full p-0.5 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={() => imageTarget && deleteImageMutation.mutate({ id: imageTarget.id, url, type: imageTab })}
                disabled={deleteImageMutation.isPending}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {(!activeGalleryImages || activeGalleryImages.length === 0) && (
            <p className="col-span-3 text-sm text-gray-400 py-6 text-center">Chưa có ảnh nào</p>
          )}
        </div>
        <label className="btn-secondary inline-flex items-center gap-2 cursor-pointer">
          <ImagePlus size={14} />
          {uploadImageMutation.isPending ? 'Đang tải lên...' : 'Thêm ảnh'}
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            disabled={uploadImageMutation.isPending}
            onChange={e => {
              const files = e.target.files
              if (!files || !imageTarget) return
              Array.from(files).forEach(file => uploadImageMutation.mutate({ id: imageTarget.id, file, type: imageTab }))
              e.target.value = ''
            }}
          />
        </label>
      </Modal>

      {/* Lightbox - xem ảnh cỡ to */}
      {lightboxIndex !== null && activeGalleryImages && lightboxIndex < activeGalleryImages.length && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[60] p-4" onClick={() => setLightboxIndex(null)}>
          <button
            className="absolute top-4 right-4 text-white/80 hover:text-white p-1"
            onClick={() => setLightboxIndex(null)}
          >
            <X size={28} />
          </button>
          {activeGalleryImages.length > 1 && (
            <button
              className="absolute left-4 top-1/2 -translate-y-1/2 text-white/80 hover:text-white p-2"
              onClick={e => { e.stopPropagation(); setLightboxIndex(i => ((i ?? 0) - 1 + activeGalleryImages!.length) % activeGalleryImages!.length) }}
            >
              <ChevronLeft size={32} />
            </button>
          )}
          <img
            src={activeGalleryImages[lightboxIndex]}
            alt=""
            className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg"
            onClick={e => e.stopPropagation()}
          />
          {activeGalleryImages.length > 1 && (
            <button
              className="absolute right-4 top-1/2 -translate-y-1/2 text-white/80 hover:text-white p-2"
              onClick={e => { e.stopPropagation(); setLightboxIndex(i => ((i ?? 0) + 1) % activeGalleryImages!.length) }}
            >
              <ChevronRight size={32} />
            </button>
          )}
          {activeGalleryImages.length > 1 && (
            <p className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/80 text-sm">
              {lightboxIndex + 1} / {activeGalleryImages.length}
            </p>
          )}
        </div>
      )}

      {/* Detail + Similar properties Modal */}
      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={`Chi tiết căn ${viewing?.unit_number || viewing?.code || ''}`}
        size="xl"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setViewing(null)}>Đóng</button>
            <button className="btn-primary" onClick={() => { if (viewing) { handleEdit(viewing); setViewing(null) } }}>Sửa căn này</button>
          </>
        }
      >
        {viewing && (
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm mb-5">
              <div><p className="text-gray-400 text-xs">Mã tin</p><p className="font-medium">{viewing.code || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Tiêu đề</p><p className="font-medium">{viewing.title}</p></div>
              <div><p className="text-gray-400 text-xs">Dự án</p><p className="font-medium">{viewing.project_name || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Tòa / Tầng</p><p className="font-medium">{viewing.block || '--'} / {viewing.floor || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Phân khu</p><p className="font-medium">{viewing.zone || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Đường</p><p className="font-medium">{viewing.road || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Loại căn</p><p className="font-medium">{viewing.property_type || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Ngang x dài</p><p className="font-medium">{viewing.dimensions || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">DT tim tường/đất / thông thủy/sàn</p><p className="font-medium">{formatArea(viewing.area_gross)} / {formatArea(viewing.area_net)}</p></div>
              <div><p className="text-gray-400 text-xs">PN / Toilet</p><p className="font-medium">{viewing.bedrooms || '--'} / {viewing.bathrooms || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">Hướng cửa / ban công</p><p className="font-medium">{viewing.direction || '--'} / {viewing.balcony_direction || '--'}</p></div>
              <div><p className="text-gray-400 text-xs">View</p><p className="font-medium">{viewing.view_type || '--'}</p></div>
              <div>
                <p className="text-gray-400 text-xs">Giá bán / Giá m²</p>
                <p className="font-medium">{formatMoneyPrecise(viewing.price)} / {formatMoneyPrecise(viewing.price_per_sqm)}</p>
                <PriceTrend current={viewing.price} prev={viewing.price_prev} changedAt={viewing.price_changed_at} changedBy={viewing.price_changed_by_name} />
              </div>
              <div>
                <p className="text-gray-400 text-xs">Giá thuê</p>
                <p className="font-medium">{viewing.price_rent ? `${formatMoneyPrecise(viewing.price_rent)}/tháng` : '--'}</p>
                <PriceTrend current={viewing.price_rent} prev={viewing.price_rent_prev} changedAt={viewing.price_rent_changed_at} changedBy={viewing.price_rent_changed_by_name} suffix="/tháng" />
              </div>
              {viewing.listing_type !== 'rent' && (
                <div><p className="text-gray-400 text-xs">Hoa hồng bán</p><p className="font-medium">{formatCommission(viewing.commission_sale_type, viewing.commission_sale_value, viewing.price)}</p></div>
              )}
              {viewing.listing_type !== 'sale' && (
                <div><p className="text-gray-400 text-xs">Hoa hồng cho thuê</p><p className="font-medium">{formatCommission(viewing.commission_rent_type, viewing.commission_rent_value, viewing.price_rent)}</p></div>
              )}
              <div><p className="text-gray-400 text-xs">Trạng thái</p><Badge label={getPropertyStatusLabel(viewing.status, viewing.listing_type)} color={PROPERTY_STATUS_COLORS[viewing.status] as never ?? 'gray'} dot /></div>
              <div><p className="text-gray-400 text-xs">Loại giao dịch</p><Badge label={LISTING_TYPE_LABELS[viewing.listing_type] ?? viewing.listing_type} color="blue" /></div>
              {viewing.tag && <div><p className="text-gray-400 text-xs">Phân loại</p><Badge label={PROPERTY_TAG_LABELS[viewing.tag] ?? viewing.tag} color={viewing.tag === 'exclusive' ? 'red' as never : 'gray' as never} /></div>}
              <div>
                <p className="text-gray-400 text-xs">Cập nhật lần cuối</p>
                <p className="font-medium">
                  {viewing.updated_by_name || '--'} · {formatDate(viewing.updated_at)} <span className="font-mono">{formatTime(viewing.updated_at)}</span>
                  {isAdmin && propertyHistoryCount > 0 && <span className="ml-1 text-gray-400 font-normal">({propertyHistoryCount} lần cập nhật)</span>}
                </p>
              </div>
            </div>
            {(viewing.description || descHistory.length > 0) && (
              <div className="mb-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <p className="text-gray-400 text-xs">Mô tả</p>
                  {descHistory.length > 0 && (
                    <p className="text-xs text-gray-400">
                      Sửa lần cuối: <span className="text-gray-600 font-medium">{descHistory[0].user_name || '--'}</span> · {formatDate(descHistory[0].changed_at)} {formatTime(descHistory[0].changed_at)}
                      <button className="ml-2 text-blue-500 hover:underline" onClick={() => setShowDescHistory(v => !v)}>
                        {showDescHistory ? 'Ẩn bản cũ' : `Xem các bản cũ (${descHistory.length})`}
                      </button>
                    </p>
                  )}
                </div>
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{viewing.description || <span className="text-gray-400">(trống)</span>}</p>
                {showDescHistory && (
                  <div className="mt-2 bg-gray-50 rounded-lg divide-y divide-gray-100 max-h-80 overflow-y-auto">
                    {descHistory.map(h => (
                      <div key={h.id} className="px-3 py-2">
                        <p className="text-xs text-gray-400 mb-1">
                          <span className="text-gray-600 font-medium">{h.user_name || '--'}</span> · {formatDate(h.changed_at)} {formatTime(h.changed_at)}
                          <span className="ml-2"><span className="text-red-500 font-bold">−</span> <span className="text-red-600">câu bị xoá</span> · <span className="text-green-600 font-bold">+</span> <span className="text-green-700">câu mới</span></span>
                        </p>
                        <TextDiff oldText={h.old_value} newText={h.new_value} className="text-sm" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {priceHistory.length > 0 && (
              <div className="mb-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Lịch sử biến động giá</p>
                <div className="bg-gray-50 rounded-lg divide-y divide-gray-100 max-h-56 overflow-y-auto">
                  {priceHistory.map(h => {
                    const up = h.new_value > h.old_value
                    const pct = h.old_value ? ((h.new_value - h.old_value) / h.old_value) * 100 : null
                    const suffix = h.field === 'price_rent' ? '/tháng' : ''
                    return (
                      <div key={h.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <span className="text-gray-500 text-xs mr-2">{h.field === 'price_rent' ? 'Giá thuê' : 'Giá bán'}</span>
                          <span className="text-gray-400 line-through">{formatMoneyPrecise(h.old_value)}{h.old_value ? suffix : ''}</span>
                          <span className="mx-1.5 text-gray-400">→</span>
                          <span className="font-medium">{formatMoneyPrecise(h.new_value)}{h.new_value ? suffix : ''}</span>
                          {pct !== null && h.new_value > 0 && (
                            <span className={`ml-2 inline-flex items-center gap-0.5 text-xs font-semibold ${up ? 'text-green-600' : 'text-red-600'}`}>
                              {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                              {formatPctChange(pct)}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-gray-400 whitespace-nowrap">{h.changed_by_name || '--'} · {formatDate(h.changed_at)} {formatTime(h.changed_at)}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {viewing.owner_name && (
              <div className="mb-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Thông tin chủ nhà</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm bg-gray-50 rounded-lg p-3">
                  <div><p className="text-gray-400 text-xs">Tên chủ nhà</p><p className="font-medium">{viewing.owner_name}</p></div>
                  <div><p className="text-gray-400 text-xs">SĐT / SĐT phụ</p><p className="font-medium flex items-center gap-2"><MaskedPhone phone={viewing.owner_phone} /> / <MaskedPhone phone={viewing.owner_phone_2} /></p></div>
                  <div><p className="text-gray-400 text-xs">Trạng thái liên hệ</p><p className="font-medium">{CONTACT_STATUS_LABELS[viewing.contact_status] ?? viewing.contact_status ?? '--'}</p></div>
                  {viewing.owner_customer_id && (
                    <div><p className="text-gray-400 text-xs">Kho khách hàng</p><p className="font-medium text-green-700">Đã liên kết{viewing.owner_customer_code ? ` · Mã ${viewing.owner_customer_code}` : ''}</p></div>
                  )}
                  {viewing.owner_notes && <div className="col-span-2 sm:col-span-3"><p className="text-gray-400 text-xs">Ghi chú</p><p className="font-medium">{viewing.owner_notes}</p></div>}
                </div>
              </div>
            )}

            {isAdmin && propertyHistory.length > 0 && (
              <div className="mb-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Lịch sử cập nhật ({propertyHistoryCount} lần)
                </p>
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-lg max-h-64 overflow-y-auto">
                  {propertyHistory.map(log => (
                    <div key={log.id} className="px-3 py-2.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-gray-800">{log.user_name || '--'}</span>
                        <span className="text-xs text-gray-400 whitespace-nowrap">
                          {formatDate(log.created_at)} <span className="font-mono">{formatTime(log.created_at)}</span>
                        </span>
                      </div>
                      {log.metadata?.changes && Object.keys(log.metadata.changes).length > 0 ? (
                        <table className="w-full text-xs mt-1.5">
                          <tbody>
                            {Object.entries(log.metadata.changes).map(([field, { old: oldVal, new: newVal }]) => ['description', 'web_description', 'notes'].includes(field) ? (
                              <tr key={field}>
                                <td className="py-0.5 pr-3 text-gray-500 capitalize whitespace-nowrap align-top">{fieldLabel(field)}</td>
                                <td colSpan={2} className="py-0.5"><TextDiff oldText={String(oldVal ?? '')} newText={String(newVal ?? '')} /></td>
                              </tr>
                            ) : (
                              <tr key={field}>
                                <td className="py-0.5 pr-3 text-gray-500 capitalize whitespace-nowrap">{fieldLabel(field)}</td>
                                <td className="py-0.5 pr-3 text-red-500 line-through decoration-red-300">{formatDiffValue(field, oldVal, 'property')}</td>
                                <td className="py-0.5 text-green-600 font-medium">{formatDiffValue(field, newVal, 'property')}{(() => { const t = diffTrend(field, oldVal, newVal); return t && (
                                  <span className={`ml-1.5 inline-flex items-center gap-0.5 font-semibold ${t.up ? 'text-green-600' : 'text-red-600'}`}>
                                    {t.up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}{formatPctChange(t.pct)}
                                  </span>
                                ) })()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="text-xs text-gray-400 mt-0.5">{log.description || 'Không có chi tiết thay đổi'}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Sản phẩm tương tự</p>
                {similarProperties.length === 0 ? (
                  <EmptyState message="Không có sản phẩm tương tự" />
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
                    {similarProperties.map(sp => (
                      <div key={sp.id} className="flex items-center justify-between px-3 py-2.5">
                        <div>
                          <p className="text-sm font-medium text-gray-800">{sp.unit_number || sp.code} - {sp.title}</p>
                          <p className="text-xs text-gray-500">{sp.project_name} · {sp.property_type} · {formatArea(sp.area_gross)} {sp.view_type ? `· View ${sp.view_type}` : ''}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-medium">{formatCurrency(sp.price)}</p>
                          <button className="text-xs text-blue-500 hover:underline" onClick={() => setViewing(sp)}>Xem</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Cùng chủ nhà{viewing.owner_name ? ` (${viewing.owner_name})` : ''}</p>
                {sameOwnerProperties.length === 0 ? (
                  <EmptyState message="Chủ nhà này chưa có căn nào khác" />
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
                    {sameOwnerProperties.map(sp => (
                      <div key={sp.id} className="flex items-center justify-between px-3 py-2.5">
                        <div>
                          <p className="text-sm font-medium text-gray-800">{sp.unit_number || sp.code} - {sp.title}</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-xs text-gray-500">{sp.project_name || sp.block || '--'}</span>
                            <Badge label={getPropertyStatusLabel(sp.status, sp.listing_type)} color={PROPERTY_STATUS_COLORS[sp.status] as never ?? 'gray'} dot />
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-medium">{formatCurrency(sp.price)}</p>
                          <button className="text-xs text-blue-500 hover:underline" onClick={() => setViewing(sp)}>Xem</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
