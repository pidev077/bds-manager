import {
  PROPERTY_STATUS_LABELS, LISTING_TYPE_LABELS, PROPERTY_TAG_LABELS, LEGAL_STATUS_LABELS,
  CONTACT_STATUS_LABELS, CUSTOMER_DEMAND_TYPE_LABELS, CUSTOMER_TYPE_LABELS, CUSTOMER_DEAL_STATUS_LABELS,
  CUSTOMER_FINANCE_ALL_LABELS, LEAD_CLASSIFICATION_LABELS, NEED_BUY_STATUS_LABELS, NEED_FINANCE_TYPE_LABELS,
  APPOINTMENT_TYPE_LABELS, APPOINTMENT_STATUS_LABELS, DEPOSIT_BOOKING_STATUS_LABELS, TRANSACTION_STATUS_LABELS,
} from '@/types'
import { formatMoneyPrecise } from '@/lib/utils'

// Nhãn tiếng Việt cho các field hay đổi nhất trên nhiều module (dùng chung cho Nhật ký hoạt động và
// lịch sử cập nhật hiện ngay trong modal chi tiết từng bản ghi) — field lạ không có trong danh sách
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
  demand_type: 'Nhu cầu', customer_type: 'Loại khách', finance_type: 'Tài chính', deal_status: 'Trạng thái',
}

export const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key.replace(/_/g, ' ')

// Field không trùng tên/ý nghĩa giữa các module — tra thẳng theo tên field là đủ, không cần biết
// object_type. Đây là phần lớn trường hợp (VD "listing_type" chỉ Kho sản phẩm mới có).
const VALUE_LABELS: Record<string, Record<string, string>> = {
  listing_type: LISTING_TYPE_LABELS,
  tag: PROPERTY_TAG_LABELS,
  legal_status: LEGAL_STATUS_LABELS,
  contact_status: CONTACT_STATUS_LABELS,
  classification: LEAD_CLASSIFICATION_LABELS,
  demand_type: CUSTOMER_DEMAND_TYPE_LABELS,
  customer_type: CUSTOMER_TYPE_LABELS,
  deal_status: CUSTOMER_DEAL_STATUS_LABELS,
  buy_status: NEED_BUY_STATUS_LABELS,
  booking_status: DEPOSIT_BOOKING_STATUS_LABELS,
}

// Field trùng tên nhưng khác nghĩa tùy module (VD "status" là trạng thái nhà bên Kho sản phẩm nhưng
// là trạng thái lịch hẹn bên Lịch hẹn) — phải biết đúng object_type mới tra ra đúng bảng nhãn.
const SCOPED_VALUE_LABELS: Record<string, Record<string, Record<string, string>>> = {
  property: { status: PROPERTY_STATUS_LABELS },
  appointment: { status: APPOINTMENT_STATUS_LABELS, type: APPOINTMENT_TYPE_LABELS },
  transaction: { status: TRANSACTION_STATUS_LABELS },
  need: { finance_type: NEED_FINANCE_TYPE_LABELS },
  customer: { finance_type: CUSTOMER_FINANCE_ALL_LABELS },
}

// objectType optional vì Nhật ký hoạt động (nhiều loại đối tượng trộn chung) mới cần truyền vào để
// tránh tra nhầm bảng nhãn — modal chi tiết của riêng 1 module (VD Kho sản phẩm) có thể bỏ qua vì
// field ở đó vốn đã không lẫn với module khác trong phần lớn trường hợp.
// Các field là số tiền / diện tích — hiện dạng "3.16 tỷ", "81.23 triệu/m²", "90.8 m²" thay vì số thô
// "3160000000" / "81000000.00" như trong DB.
const MONEY_SUFFIX: Record<string, string> = {
  price: '', price_rent: '/tháng', price_per_sqm: '/m²', value: '', total_amount: '', selling_price: '',
}
const AREA_FIELDS = ['area_gross', 'area_net']

// Tăng/giảm bao nhiêu % giữa giá cũ và mới (chỉ với field tiền, và chỉ khi cả 2 giá đều có).
export const diffTrend = (field: string, oldVal: unknown, newVal: unknown): { up: boolean; pct: number } | null => {
  if (!(field in MONEY_SUFFIX)) return null
  const o = Number(oldVal) || 0
  const n = Number(newVal) || 0
  if (!o || !n || o === n) return null
  return { up: n > o, pct: ((n - o) / o) * 100 }
}

export const formatDiffValue = (field: string, value: unknown, objectType?: string): string => {
  if (value === null || value === undefined || value === '') return '(trống)'
  if (field in MONEY_SUFFIX) {
    const v = Number(value) || 0
    return v ? formatMoneyPrecise(v) + MONEY_SUFFIX[field] : '(trống)'
  }
  if (AREA_FIELDS.includes(field)) {
    const v = Number(value) || 0
    return v ? `${v} m²` : '(trống)'
  }
  const key = String(value)
  const scoped = objectType ? SCOPED_VALUE_LABELS[objectType]?.[field] : undefined
  const map = scoped ?? VALUE_LABELS[field]
  return map?.[key] ?? key
}
