export interface BdsConfig {
  apiUrl: string
  nonce: string
  siteUrl: string
  adminUrl: string
  pluginUrl: string
  user: CurrentUser
}

export interface CurrentUser {
  id: number
  name: string
  email: string
  roles: string[]
  avatar: string
  is_admin: boolean
  is_manager: boolean
  segment: 'sale' | 'rent' | 'both'
}

export const SEGMENT_LABELS: Record<string, string> = {
  sale: 'Bán',
  rent: 'Cho thuê',
  both: 'Cả hai',
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  totalPages: number
  page: number
  perPage: number
}

// ─── Property ────────────────────────────────────────────────────────────────
export interface Property {
  id: number
  code: string
  title: string
  project_name: string
  block: string
  zone: string
  floor: string
  unit_number: string
  area_gross: number
  area_net: number
  bedrooms: number
  bathrooms: number
  direction: string
  balcony_direction: string
  view_type: string
  price: number
  price_per_sqm: number
  price_rent: number
  listing_type: 'sale' | 'rent' | 'both'
  commission_sale_type: 'percent' | 'fixed'
  commission_sale_value: number
  commission_rent_type: 'percent' | 'fixed'
  commission_rent_value: number
  status: 'available' | 'sold' | 'cancelled'
  property_type: string
  fund_type: string
  component: string
  standard: string
  road: string
  dimensions: string
  tag: string
  legal_status: string
  is_exclusive: boolean
  description: string
  images: string[] | null
  documents_images: string[] | null
  web_title: string
  web_description: string
  sale_contact: string
  video_url: string
  created_by: number
  updated_by: number
  updated_by_name?: string
  created_at: string
  updated_at: string
  // Chủ nhà (từ bds_property_owners, gộp thẳng vào Kho sản phẩm)
  owner_id: number | null
  owner_name: string
  owner_phone: string
  owner_phone_2: string
  owner_email: string
  contact_status: string
  owner_selling_price: number | null
  owner_commission_rate: number | null
  owner_notes: string
  // Chủ nhà đã chuyển sang Kho khách hàng (khách đầu tư/tiềm năng) — null nếu chưa liên kết.
  owner_customer_id: number | null
  // Lần đổi giá gần nhất (từ bds_price_history) — null nếu giá chưa từng đổi.
  // Lần sửa mô tả gần nhất (từ Nhật ký hoạt động) — null nếu chưa ai sửa.
  description_changed_at: string | null
  description_changed_by_name: string
  price_prev: number | null
  price_changed_at: string | null
  price_changed_by_name: string
  price_rent_prev: number | null
  price_rent_changed_at: string | null
  price_rent_changed_by_name: string
  owner_customer_code: string
  owner_customer_name: string
  cust_demand_type: string
  cust_customer_type: string
  cust_finance_type: string
  cust_classification: string
  cust_source_detail: string
  cust_zone_preference: string
  cust_property_type_interest: string
  cust_area_interest: string
  cust_direction_interest: string
  // Chỉ có trong response của create/update khi có yêu cầu chuyển chủ nhà sang Kho khách hàng.
  customer_sync?: { status: 'created' | 'linked' | 'updated' | 'conflict' | 'error'; customer_id?: number; message: string }
}

export const CUSTOMER_SOURCES = ['Facebook', 'Zalo', 'Website', 'Giới thiệu', 'Sự kiện', 'Telemarketing', 'idp-form-submission', 'Chủ nhà ký gửi', 'Khác']

export const CONTACT_STATUS_LABELS: Record<string, string> = {
  contacted: 'Đã liên hệ',
  unreachable: 'Không liên hệ được',
  subscriber_off: 'Thuê bao',
}

export const LEGAL_STATUS_LABELS: Record<string, string> = {
  so_hong: 'Sổ hồng',
  hdmb: 'HĐMB',
  dang_lam_so: 'Đang làm sổ',
}

export interface Project {
  id: number
  name: string
  web_description: string | null
  images: string[] | null
  video_url: string | null
  is_published: boolean
  created_at: string
  property_count: number
}

// Đường / phân khu dùng chung cấu trúc với Dự án — đều là kho dữ liệu tên cố định.
export interface Road {
  id: number
  name: string
  created_at: string
  property_count: number
}

export interface Zone {
  id: number
  name: string
  created_at: string
  property_count: number
}

// 3 trạng thái áp dụng chung cho cả bán lẫn cho thuê — dùng làm fallback khi chưa rõ listing_type.
export const PROPERTY_STATUS_LABELS: Record<string, string> = {
  available: 'Đang bán/cho thuê',
  cancelled: 'Ngưng bán/cho thuê',
  sold: 'Đã bán/cho thuê',
}

export const PROPERTY_STATUS_COLORS: Record<string, string> = {
  available: 'green',
  cancelled: 'gray',
  sold: 'red',
}

export const LISTING_TYPE_LABELS: Record<string, string> = {
  sale: 'Bán',
  rent: 'Cho thuê',
  both: 'Bán và cho thuê',
}

// Dùng chung cho "Loại BĐS" ở Kho sản phẩm và "Loại BĐS quan tâm" ở Khách hàng — 1 danh sách duy nhất
// để cả hệ thống đồng nhất, tránh mỗi nơi định nghĩa 1 kiểu khác nhau.
export const PROPERTY_TYPE_OPTIONS = ['Liền kề', 'Biệt thự', 'Căn hộ']

export const DIRECTION_OPTIONS = ['Đông', 'Tây', 'Nam', 'Bắc', 'Đông Nam', 'Đông Bắc', 'Tây Nam', 'Tây Bắc', 'ĐB - ĐN', 'TB - TN']

export const COMMISSION_TYPE_LABELS: Record<string, string> = {
  percent: '% hoa hồng',
  fixed: 'Số tiền cố định',
}

// value đang ở % (áp lên base = giá bán/giá thuê) hay số tiền cố định — dùng để hiển thị kèm số tiền
// quy đổi cho dễ hình dung khi type='percent'.
export const formatCommission = (
  type: string | undefined, value: number | undefined | null, base: number | undefined | null
): string => {
  if (!value) return '--'
  if (type === 'fixed') return `${value.toLocaleString('vi-VN')} đ`
  const approx = base ? ` (≈ ${Math.round((base * value) / 100).toLocaleString('vi-VN')} đ)` : ''
  return `${value}%${approx}`
}

// Nhãn trạng thái chính xác hơn theo từng loại giao dịch (VD: căn chỉ cho thuê thì "Đang cho thuê"
// thay vì "Đang bán/cho thuê" chung chung). Dùng getPropertyStatusLabel() thay vì tra thẳng
// PROPERTY_STATUS_LABELS ở bất cứ đâu hiển thị trạng thái 1 property cụ thể.
const PROPERTY_STATUS_LABELS_BY_LISTING: Record<string, Record<string, string>> = {
  sale: { available: 'Đang bán', cancelled: 'Ngưng bán', sold: 'Đã bán' },
  rent: { available: 'Đang cho thuê', cancelled: 'Ngưng cho thuê', sold: 'Đã cho thuê' },
  both: PROPERTY_STATUS_LABELS,
}

export const getPropertyStatusLabel = (status: string, listingType?: string): string =>
  (PROPERTY_STATUS_LABELS_BY_LISTING[listingType ?? ''] ?? PROPERTY_STATUS_LABELS)[status] ?? status

export const PROPERTY_TAG_LABELS: Record<string, string> = {
  normal: 'Thường',
  exclusive: 'Độc quyền',
}

export const STANDARD_OPTIONS: { value: string; label: string }[] = [
  { value: 'basic', label: 'Hoàn thiện cơ bản' },
  { value: 'full', label: 'Hoàn thiện full nội thất' },
  { value: 'raw', label: 'Hoàn thiện phần thô' },
]

// ─── Customer ─────────────────────────────────────────────────────────────────
export interface Customer {
  id: number
  code: string
  full_name: string
  phone: string
  email: string
  source_detail: string
  source_url: string
  connection_status: string
  verification_status: string
  cdp_segment: string
  classification: string
  auto_classification: string
  referrer_id: number | null
  referrer_name?: string
  demand_type: 'buy' | 'rent' | 'both'
  customer_type: string
  finance_type: string
  zone_preference: string
  deal_status: 'in_progress' | 'stopped' | 'done'
  property_type_interest: string
  area_interest: string
  direction_interest: string
  notes: string
  // Khách chung của công ty (ai cũng xem + ghi nhật ký, chỉ admin sửa) / khách riêng của 1 sale.
  scope: 'company' | 'personal'
  my_claim_pending?: boolean
  claim_pending_count?: number
  assigned_to: number
  assigned_to_name?: string
  created_by: number
  updated_by: number
  updated_by_name?: string
  created_at: string
  updated_at: string
}

export const CUSTOMER_DEMAND_TYPE_LABELS: Record<string, string> = {
  buy: 'Mua',
  rent: 'Thuê',
  both: 'Mua và thuê',
}

export const CUSTOMER_TYPE_LABELS: Record<string, string> = {
  investment: 'Đầu tư',
  living: 'Ở',
  business: 'Kinh doanh',
}

// "Tài chính" ở form khách hàng là các mốc tiền cụ thể chứ không phải hình thức thanh toán (khác
// NEED_FINANCE_TYPE_LABELS dùng cho Nhu cầu mua) — mốc đổi theo Nhu cầu: mua tính theo tỷ (khoản lớn,
// trả 1 lần/vay mua), thuê tính theo triệu/tháng (chi phí định kỳ) nên 2 thang hoàn toàn khác nhau.
export const CUSTOMER_FINANCE_BUY_LABELS: Record<string, string> = {
  under_1b: 'Dưới 1 tỷ',
  from_1_3b: '1 - 3 tỷ',
  from_3_5b: '3 - 5 tỷ',
  from_5_7b: '5 - 7 tỷ',
  from_7_10b: '7 - 10 tỷ',
  from_10_15b: '10 - 15 tỷ',
  from_15_20b: '15 - 20 tỷ',
  over_20b: 'Trên 20 tỷ',
}
export const CUSTOMER_FINANCE_RENT_LABELS: Record<string, string> = {
  under_5m: 'Dưới 5 triệu/tháng',
  from_5_10m: '5 - 10 triệu/tháng',
  from_10_15m: '10 - 15 triệu/tháng',
  from_15_20m: '15 - 20 triệu/tháng',
  from_20_30m: '20 - 30 triệu/tháng',
  over_30m: 'Trên 30 triệu/tháng',
}
// Gộp cả 2 thang mua/thuê — dùng khi không biết trước khách đang mua hay thuê (lọc, hiện lịch sử...).
export const CUSTOMER_FINANCE_ALL_LABELS: Record<string, string> = { ...CUSTOMER_FINANCE_BUY_LABELS, ...CUSTOMER_FINANCE_RENT_LABELS }

// 3 pha giống hệt mô hình trạng thái của Kho sản phẩm (Đang/Ngưng/Đã) nhưng đứng từ góc độ khách hàng.
export const CUSTOMER_DEAL_STATUS_LABELS: Record<string, string> = {
  in_progress: 'Đang mua/thuê',
  stopped: 'Ngưng',
  done: 'Đã mua/thuê',
}

export const CUSTOMER_DEAL_STATUS_COLORS: Record<string, string> = {
  in_progress: 'green',
  stopped: 'gray',
  done: 'red',
}

// "Phân loại" (mức độ ưu tiên chăm sóc) dùng chung 1 thang đo cho cả Khách hàng lẫn Nhu cầu mua,
// giống hệt "Phân loại" đã chuẩn hoá ở Kho sản phẩm (HOT/Ưu tiên/Thường) để toàn hệ thống đồng nhất.
export const LEAD_CLASSIFICATION_LABELS: Record<string, string> = {
  hot: 'HOT',
  priority: 'Ưu tiên',
  normal: 'Thường',
}

export const LEAD_CLASSIFICATION_COLORS: Record<string, string> = {
  hot: 'red',
  priority: 'yellow',
  normal: 'gray',
}

// ─── Need ─────────────────────────────────────────────────────────────────────
export interface Need {
  id: number
  code: string
  title: string
  customer_id: number
  customer_name?: string
  customer_phone?: string
  type: string
  tier: 'primary' | 'secondary'
  project_preference: string
  budget_min: number
  budget_max: number
  bedrooms: string
  area_min: number
  area_max: number
  activity_status: 'active' | 'inactive'
  buy_status: string
  processing_status: string
  classification: string
  label_tag: string
  need_type: string
  finance_type: string
  score: number
  assigned_to: number
  assigned_to_name?: string
  created_by: number
  created_at: string
  updated_at: string
}

// Trạng thái mua = ý định/khả năng mua của khách cho nhu cầu này (khác processing_status, vốn là
// tiến trình xử lý nội bộ của sale: chưa xử lý → xác thực → hẹn → gặp → giao dịch → xong).
export const NEED_BUY_STATUS_LABELS: Record<string, string> = {
  considering: 'Đang cân nhắc',
  ready: 'Sẵn sàng mua',
  purchased: 'Đã mua',
  not_buying: 'Không mua nữa',
}

export const NEED_BUY_STATUS_COLORS: Record<string, string> = {
  considering: 'yellow',
  ready: 'blue',
  purchased: 'green',
  not_buying: 'gray',
}

export const NEED_FINANCE_TYPE_LABELS: Record<string, string> = {
  cash: 'Tiền mặt',
  bank_loan: 'Vay ngân hàng',
  mixed: 'Kết hợp (tiền mặt + vay)',
}

// ─── Appointment ──────────────────────────────────────────────────────────────
export interface Appointment {
  id: number
  type: string
  customer_id: number
  customer_name?: string
  customer_phone?: string
  need_id: number | null
  property_id: number | null
  assigned_to: number
  assigned_to_name?: string
  handler: number | null
  handler_name?: string
  location: string
  appointment_date: string | null
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled'
  status_updated_at: string | null
  notes: string
  created_by: number
  created_by_name?: string
  created_at: string
  updated_at: string
}

export const APPOINTMENT_TYPE_LABELS: Record<string, string> = {
  consultation: 'Hẹn tư vấn',
  showroom: 'Hẹn thăm nhà mẫu',
  site_visit: 'Hẹn xem nhà',
  other: 'Khác',
}

export const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Chưa xác nhận',
  confirmed: 'Đã xác nhận',
  completed: 'Đã hoàn thành',
  cancelled: 'Đã hủy',
}

// ─── Deposit ──────────────────────────────────────────────────────────────────
export interface Deposit {
  id: number
  name: string
  customer_id: number
  customer_name?: string
  property_id: number | null
  campaign: string
  project: string
  zone: string
  activity_status: string
  booking_status: string
  booking_count: number
  total_amount: number
  property_type: string
  specific_request: string
  assigned_to: number
  assigned_to_name?: string
  support_person: number | null
  support_person_name?: string
  notes: string
  created_by: number
  created_at: string
  updated_at: string
}

export const DEPOSIT_BOOKING_STATUS_LABELS: Record<string, string> = {
  pending: 'Chờ xử lý',
  confirmed: 'Đã xác nhận',
  converted: 'Đã chuyển cọc chính thức',
  cancelled: 'Đã hủy',
  refunded: 'Đã hoàn cọc',
}

export const DEPOSIT_BOOKING_STATUS_COLORS: Record<string, string> = {
  pending: 'yellow',
  confirmed: 'blue',
  converted: 'green',
  cancelled: 'gray',
  refunded: 'orange',
}

// ─── Transaction ──────────────────────────────────────────────────────────────
export interface Transaction {
  id: number
  name: string
  customer_id: number
  customer_name?: string
  property_id: number | null
  property_title?: string
  property_code?: string
  value: number
  source_customer: string
  source_transaction: string
  stage: string
  status: string
  project: string
  tier: 'primary' | 'secondary'
  commission: number
  assigned_to: number
  assigned_to_name?: string
  inspector: number | null
  inspector_name?: string
  notes: string
  created_by: number
  created_by_name?: string
  created_at: string
  updated_at: string
}

// "Giai đoạn" giữ nguyên các giá trị tiếng Việt hiện có (không đổi key) để không cần migrate dữ liệu cũ,
// chỉ thêm màu theo giai đoạn thay vì luôn 1 màu xanh dương như trước.
export const TRANSACTION_STAGE_COLORS: Record<string, string> = {
  'Đặt cọc': 'yellow',
  'Ký HĐMB': 'blue',
  'Bàn giao': 'purple',
  'Hoàn thành': 'green',
}

export const TRANSACTION_STATUS_LABELS: Record<string, string> = {
  in_progress: 'Đang xử lý',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
}

export const TRANSACTION_STATUS_COLORS: Record<string, string> = {
  in_progress: 'blue',
  completed: 'green',
  cancelled: 'red',
}

// ─── KPI ──────────────────────────────────────────────────────────────────────
export interface KPI {
  user_id: number
  user_name?: string
  user_email?: string
  role?: string
  period: string
  date_from: string
  date_to: string
  properties: number
  customers: number
  needs: number
  appointments_total: number
  appointments_done: number
  site_visit_done: number
  deposits: number
  transactions: number
  transaction_value: number
  commission: number
  trend: TrendItem[]
}

export interface TrendItem {
  month: string
  customers: number
  transactions: number
  value: number
}

// ─── Activity Log ─────────────────────────────────────────────────────────────
export interface ActivityLog {
  id: number
  user_id: number
  user_name?: string
  action: string
  action_label?: string
  object_type: string
  object_id: number
  description: string
  ip_address: string
  created_at: string
  metadata?: { changes?: Record<string, { old: unknown; new: unknown }> } | null
}

// ─── Notification ─────────────────────────────────────────────────────────────
export interface Notification {
  id: number
  user_id: number
  type: string
  title: string
  message: string
  object_type: string
  object_id: number
  is_read: number
  read_at: string | null
  created_at: string
}

// ─── User ─────────────────────────────────────────────────────────────────────
export interface User {
  id: number
  username: string
  display_name: string
  email: string
  roles: string[]
  role_label: string
  avatar: string
  registered: string
  is_admin: boolean
  is_manager: boolean
  segment: 'sale' | 'rent' | 'both'
}

// ─── Cart Item ────────────────────────────────────────────────────────────────
export interface CartItem {
  id: number
  property_id: number
  property_code?: string
  property_title?: string
  property_price?: number
  property_price_rent?: number
  property_listing_type?: string
  property_project?: string
  property_status?: string
  property_area_gross?: number
  property_bedrooms?: number
  property_type?: string
  added_by: number
  created_at: string
}

// ─── Document ─────────────────────────────────────────────────────────────────
export interface BdsDocument {
  id: number
  project_name: string
  category: string
  title: string
  file_url: string
  file_name: string
  file_size: number
  uploaded_by: number
  uploaded_by_name?: string
  created_at: string
}

export const DOCUMENT_CATEGORY_LABELS: Record<string, string> = {
  price_list: 'Bảng giá',
  policy: 'Chính sách bán hàng',
  pdf: 'File PDF',
  floor_plan: 'Mặt bằng',
  legal: 'Pháp lý',
  video: 'Video dự án',
}

// ─── Care Log ─────────────────────────────────────────────────────────────────
export interface CustomerClaim {
  id: number
  customer_id: number
  customer_name: string
  customer_phone: string
  customer_scope: string
  requested_by: number
  requested_by_name?: string
  note: string
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
}

export interface CareLog {
  id: number
  customer_id: number
  log_type: string
  content: string
  log_date: string
  created_by: number
  created_by_name?: string
  created_at: string
}

export const CARE_LOG_TYPE_LABELS: Record<string, string> = {
  call: 'Gọi điện',
  send_price: 'Gửi bảng giá',
  appointment: 'Hẹn xem nhà',
  visit: 'Đã xem nhà',
  consideration: 'Đang cân nhắc',
  note: 'Ghi chú khác',
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
export interface DashboardNewPropertyItem {
  id: number
  code: string
  unit_number: string
  title: string
  project_name: string
  status: string
  price: number
  updated_at: string
}

export interface DashboardNeedItem {
  id: number
  title: string
  processing_status: string
  activity_status: string
  customer_id: number
  customer_name: string
}

export interface DashboardAppointmentItem {
  id: number
  type: string
  status: string
  appointment_date: string
  customer_id: number
  customer_name: string
}

export interface DashboardStats {
  primary_count: number
  secondary_count: number
  total_properties: number
  available_count: number
  cancelled_count: number
  sold_count: number
  new_today_count: number
  new_today_items: DashboardNewPropertyItem[]
  needs_pending_count: number
  needs_pending_items: DashboardNeedItem[]
  appointments_today_count: number
  appointments_today_items: DashboardAppointmentItem[]
}

// ─── Sale Request ──────────────────────────────────────────────────────────────
export interface SaleRequest {
  id: number
  code: string
  full_name: string
  phone: string
  email: string
  business_region: string
  team: string
  status: 'pending' | 'supplement' | 'rejected' | 'approved'
  handler: number | null
  created_by: number
  created_at: string
}

export interface DescriptionHistoryItem {
  id: number
  old_value: string
  new_value: string
  user_name: string
  changed_at: string
}

export interface PriceHistoryItem {
  id: number
  field: 'price' | 'price_rent'
  old_value: number
  new_value: number
  changed_by: number
  changed_by_name?: string
  changed_at: string
}
