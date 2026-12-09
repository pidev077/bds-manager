import axios, { AxiosError } from 'axios'
import type { BdsConfig } from '@/types'

declare global {
  interface Window {
    bdsConfig: BdsConfig
  }
}

const getConfig = (): BdsConfig => {
  if (typeof window !== 'undefined' && window.bdsConfig) return window.bdsConfig
  // Dev fallback
  return {
    apiUrl: 'http://bds.local/wp-json/bds/v1',
    nonce: '',
    siteUrl: 'http://bds.local',
    adminUrl: 'http://bds.local/wp-admin/',
    pluginUrl: '/',
    user: { id: 1, name: 'Admin', email: 'admin@bds.local', roles: ['administrator'], avatar: '', is_admin: true, is_manager: true, segment: 'both' },
  }
}

const api = axios.create({
  baseURL: getConfig().apiUrl,
  headers: {
    'Content-Type': 'application/json',
    'X-WP-Nonce': getConfig().nonce,
  },
})

// Refresh nonce on 403 and retry once
api.interceptors.response.use(
  res => res,
  async (err: AxiosError) => {
    if (err.response?.status === 401 || err.response?.status === 403) {
      window.location.href = getConfig().siteUrl + '/wp-login.php?redirect_to=' + encodeURIComponent(window.location.href)
    }
    return Promise.reject(err)
  }
)

export type ApiError = { message: string; code?: string }

function parseError(err: unknown): ApiError {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined
    return { message: (data?.message as string) || err.message, code: data?.code as string }
  }
  return { message: 'Có lỗi xảy ra' }
}

// Khi mã căn trùng khác loại hình (VD: 1 căn đang cho thuê, giờ nhập thêm bán), backend từ chối tạo
// dòng mới và trả kèm căn đang có (data.mergeable + data.property) để client mở form sửa, tự chuyển
// sang "Bán và cho thuê" thay vì báo lỗi khô khan.
function getMergeableProperty(err: unknown): Record<string, unknown> | null {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { data?: { mergeable?: boolean; property?: Record<string, unknown> } } | undefined
    if (data?.data?.mergeable && data.data.property) return data.data.property
  }
  return null
}

// ─── Generic helpers ──────────────────────────────────────────────────────────
export const extractPagination = (headers: Record<string, string>) => ({
  total: parseInt(headers['x-wp-total'] ?? '0'),
  totalPages: parseInt(headers['x-wp-totalpages'] ?? '1'),
})

// ─── Properties ───────────────────────────────────────────────────────────────
export const propertiesApi = {
  list: (params?: Record<string, unknown>) => api.get('/properties', { params }),
  get:  (id: number) => api.get(`/properties/${id}`),
  similar: (id: number) => api.get(`/properties/${id}/similar`),
  sameOwner: (id: number) => api.get(`/properties/${id}/same-owner`),
  priceHistory: (id: number) => api.get(`/properties/${id}/price-history`),
  descriptionHistory: (id: number) => api.get(`/properties/${id}/description-history`),
  checkUnitNumber: (params: { unit_number: string; listing_type: string; exclude_id?: number }) => api.get('/properties/check-unit-number', { params }),
  filterOptions: () => api.get('/properties/filter-options'),
  updatedTodayCounts: () => api.get('/properties/updated-today-counts'),
  markUpdatedSeen: (listing_type: 'sale' | 'rent') => api.post('/properties/mark-updated-seen', { listing_type }),
  create: (data: unknown) => api.post('/properties', data),
  update: (id: number, data: unknown) => api.put(`/properties/${id}`, data),
  delete: (id: number) => api.delete(`/properties/${id}`),
  uploadImage: (id: number, formData: FormData, type: 'property' | 'document' = 'property') =>
    api.post(`/properties/${id}/images`, formData, { headers: { 'Content-Type': 'multipart/form-data' }, params: { type } }),
  deleteImage: (id: number, url: string, type: 'property' | 'document' = 'property') =>
    api.delete(`/properties/${id}/images`, { params: { url, type } }),
}

// ─── Customers ────────────────────────────────────────────────────────────────
export const customersApi = {
  list: (params?: Record<string, unknown>) => api.get('/customers', { params }),
  get:  (id: number) => api.get(`/customers/${id}`),
  create: (data: unknown) => api.post('/customers', data),
  update: (id: number, data: unknown) => api.put(`/customers/${id}`, data),
  delete: (id: number) => api.delete(`/customers/${id}`),
  filterOptions: () => api.get('/customers/filter-options'),
  claim: (id: number, note: string) => api.post(`/customers/${id}/claim`, { note }),
  release: (id: number) => api.post(`/customers/${id}/release`),
  claims: (status = 'pending') => api.get('/customer-claims', { params: { status } }),
  decideClaim: (id: number, decision: 'approve' | 'reject') => api.post(`/customer-claims/${id}/${decision}`),
}

// ─── Needs ────────────────────────────────────────────────────────────────────
export const needsApi = {
  list: (params?: Record<string, unknown>) => api.get('/needs', { params }),
  get:  (id: number) => api.get(`/needs/${id}`),
  matches: (id: number) => api.get(`/needs/${id}/matches`),
  create: (data: unknown) => api.post('/needs', data),
  update: (id: number, data: unknown) => api.put(`/needs/${id}`, data),
  delete: (id: number) => api.delete(`/needs/${id}`),
}

// ─── Appointments ─────────────────────────────────────────────────────────────
export const appointmentsApi = {
  list: (params?: Record<string, unknown>) => api.get('/appointments', { params }),
  get:  (id: number) => api.get(`/appointments/${id}`),
  create: (data: unknown) => api.post('/appointments', data),
  update: (id: number, data: unknown) => api.put(`/appointments/${id}`, data),
  delete: (id: number) => api.delete(`/appointments/${id}`),
}

// ─── Deposits ─────────────────────────────────────────────────────────────────
export const depositsApi = {
  list: (params?: Record<string, unknown>) => api.get('/deposits', { params }),
  get:  (id: number) => api.get(`/deposits/${id}`),
  create: (data: unknown) => api.post('/deposits', data),
  update: (id: number, data: unknown) => api.put(`/deposits/${id}`, data),
  delete: (id: number) => api.delete(`/deposits/${id}`),
}

// ─── Transactions ─────────────────────────────────────────────────────────────
export const transactionsApi = {
  list: (params?: Record<string, unknown>) => api.get('/transactions', { params }),
  get:  (id: number) => api.get(`/transactions/${id}`),
  create: (data: unknown) => api.post('/transactions', data),
  update: (id: number, data: unknown) => api.put(`/transactions/${id}`, data),
  delete: (id: number) => api.delete(`/transactions/${id}`),
}

// ─── KPI ──────────────────────────────────────────────────────────────────────
export const kpiApi = {
  me:      (params?: Record<string, unknown>) => api.get('/kpi/me', { params }),
  summary: (params?: Record<string, unknown>) => api.get('/kpi/summary', { params }),
  user:    (userId: number, params?: Record<string, unknown>) => api.get(`/kpi/users/${userId}`, { params }),
}

// ─── Activity ─────────────────────────────────────────────────────────────────
export const activityApi = {
  list:   (params?: Record<string, unknown>) => api.get('/activity', { params }),
  me:     (params?: Record<string, unknown>) => api.get('/activity/me', { params }),
  track:  (action: string, objectType = '', objectId = 0, description = '') =>
    api.post('/activity/track', { action, object_type: objectType, object_id: objectId, description }),
}

// ─── Notifications ────────────────────────────────────────────────────────────
export const notificationsApi = {
  list:       (params?: Record<string, unknown>) => api.get('/notifications', { params }),
  unreadCount: () => api.get('/notifications/unread-count'),
  markRead:   (id: number) => api.put(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
}

// ─── Users ────────────────────────────────────────────────────────────────────
export const usersApi = {
  list:   (params?: Record<string, unknown>) => api.get('/users', { params }),
  me:     () => api.get('/users/me'),
  get:    (id: number) => api.get(`/users/${id}`),
  create: (data: unknown) => api.post('/users', data),
  update: (id: number, data: unknown) => api.put(`/users/${id}`, data),
  delete: (id: number) => api.delete(`/users/${id}`),
}

// ─── Cart ─────────────────────────────────────────────────────────────────────
export const cartApi = {
  // Giỏ hàng cá nhân của tài khoản đang đăng nhập — không gắn khách hàng.
  list: (listingType?: 'sale' | 'rent') => api.get('/cart', { params: { listing_type: listingType } }),
  propertyIds: () => api.get<number[]>('/cart/property-ids'),
  add: (data: { property_id: number }) => api.post('/cart', data),
  remove: (id: number) => api.delete(`/cart/${id}`),
  removeByProperty: (propertyId: number) => api.delete(`/cart/property/${propertyId}`),
}

// ─── Documents ────────────────────────────────────────────────────────────────
export const documentsApi = {
  list: (params?: Record<string, unknown>) => api.get('/documents', { params }),
  upload: (formData: FormData) => api.post('/documents/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  delete: (id: number) => api.delete(`/documents/${id}`),
}

// ─── Care Logs ────────────────────────────────────────────────────────────────
export const careLogsApi = {
  list: (customerId: number) => api.get('/care-logs', { params: { customer_id: customerId } }),
  create: (data: { customer_id: number; log_type: string; content: string; log_date?: string }) => api.post('/care-logs', data),
  delete: (id: number) => api.delete(`/care-logs/${id}`),
}

// ─── Projects ─────────────────────────────────────────────────────────────────
type ProjectPayload = { name: string; web_description?: string; video_url?: string; is_published?: boolean }
export const projectsApi = {
  list: () => api.get('/projects'),
  create: (data: ProjectPayload) => api.post('/projects', data),
  update: (id: number, data: ProjectPayload) => api.put(`/projects/${id}`, data),
  delete: (id: number) => api.delete(`/projects/${id}`),
  uploadImage: (id: number, formData: FormData) =>
    api.post(`/projects/${id}/images`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  deleteImage: (id: number, url: string) => api.delete(`/projects/${id}/images`, { params: { url } }),
}

// ─── Roads / Zones (kho dữ liệu tên đường / phân khu cố định) ──────────────────
export const roadsApi = {
  list: () => api.get('/roads'),
  create: (data: { name: string }) => api.post('/roads', data),
  update: (id: number, data: { name: string }) => api.put(`/roads/${id}`, data),
  delete: (id: number) => api.delete(`/roads/${id}`),
}
export const zonesApi = {
  list: () => api.get('/zones'),
  create: (data: { name: string }) => api.post('/zones', data),
  update: (id: number, data: { name: string }) => api.put(`/zones/${id}`, data),
  delete: (id: number) => api.delete(`/zones/${id}`),
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
export const dashboardApi = {
  stats: () => api.get('/dashboard/stats'),
}

export { parseError, getMergeableProperty }
export default api
