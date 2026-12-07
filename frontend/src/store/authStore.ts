import { create } from 'zustand'
import type { CurrentUser } from '@/types'

interface AuthState {
  user: CurrentUser | null
  setUser: (user: CurrentUser) => void
}

const getInitialUser = (): CurrentUser | null => {
  if (typeof window !== 'undefined' && window.bdsConfig?.user) {
    return window.bdsConfig.user
  }
  return null
}

// Quyền SỬA/CẬP NHẬT 1 bản ghi (khớp BDS_API_Base::can_edit_record ở backend): admin sửa được tất cả,
// còn quản lý và nhân viên chỉ sửa được bản ghi mình phụ trách hoặc tự tạo. Quản lý vẫn XEM được toàn đội.
export const canEditRecord = (
  user: CurrentUser | null | undefined,
  row: { assigned_to?: number | string | null; created_by?: number | string | null } | null | undefined,
): boolean => {
  if (!user || !row) return false
  if (user.is_admin) return true
  return Number(row.assigned_to) === user.id || Number(row.created_by) === user.id
}

// Khách hàng có thêm phân loại CHUNG (của công ty) / RIÊNG (của 1 sale) — khớp BDS_API_Base ở backend.
type CustomerLike = { scope?: string; assigned_to?: number | string | null; created_by?: number | string | null }
// Sửa thông tin khách: khách chung chỉ admin; khách riêng như bản ghi thường.
export const canEditCustomer = (user: CurrentUser | null | undefined, c: CustomerLike | null | undefined): boolean => {
  if (!user || !c) return false
  if (c.scope === 'company') return !!user.is_admin
  return canEditRecord(user, c)
}
// Thêm nhật ký chăm sóc: khách chung ai cũng được; khách riêng chỉ người phụ trách/admin.
export const canCareCustomer = (user: CurrentUser | null | undefined, c: CustomerLike | null | undefined): boolean => {
  if (!user || !c) return false
  return c.scope === 'company' || canEditRecord(user, c)
}
// Xoá 1 dòng nhật ký: khách chung chỉ xoá dòng của chính mình (admin xoá hết); khách riêng người phụ trách/admin.
export const canDeleteCareLog = (user: CurrentUser | null | undefined, c: CustomerLike | null | undefined, log: { created_by?: number | string }): boolean => {
  if (!user || !c) return false
  if (c.scope === 'company') return !!user.is_admin || Number(log.created_by) === user.id
  return canEditRecord(user, c)
}

export const VIEW_ONLY_MESSAGE = 'Bạn chỉ có quyền xem — bản ghi này do sale khác phụ trách'

export const useAuthStore = create<AuthState>(set => ({
  user: getInitialUser(),
  setUser: (user) => set({ user }),
}))
