import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { Bell, ChevronDown, User, LogOut, BarChart2, Activity, Users, LayoutGrid, CalendarClock, Target, ReceiptText, UserCog, Building2, MapPin, Menu, X, ShoppingCart, KeyRound, UserRound, UsersRound, Contact, HandHelping } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { notificationsApi, customersApi } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { useNotificationStore } from '@/store/notificationStore'
import { formatRelativeTime, formatDateTime } from '@/lib/utils'
import type { Notification } from '@/types'
import toast from 'react-hot-toast'

type DropdownSubItem = {
  label: string; to: string; icon?: React.ElementType; adminOnly?: boolean
  privOnly?: boolean                // admin + quản lý
  segment?: 'sale' | 'rent'         // ẩn với sale chỉ làm mảng còn lại
  hint?: string                     // dòng mô tả nhỏ dưới nhãn
  badge?: 'claims'                  // số yêu cầu nhận khách chờ duyệt (admin)
  dividerBefore?: boolean
}

type NavItem =
  | { label: string; to: string; dropdown?: never; adminOnly?: boolean; segment?: 'sale' | 'rent' }
  | { label: string; to?: never; dropdown: DropdownSubItem[]; adminOnly?: boolean }

// Menu chính theo đúng 9 mục trong tài liệu "Hệ thống kho sản phẩm cho sale"
const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/dashboard' },
  { label: 'Kho sản phẩm', to: '/properties' },
  { label: 'Quản lý công việc', to: '/tasks' },
  // Giỏ hàng là giỏ CÁ NHÂN của từng sale — không liên quan khách chung/riêng.
  {
    label: 'Giỏ hàng của tôi',
    dropdown: [
      { label: 'Giỏ hàng bán', to: '/cart-sale', icon: ShoppingCart, segment: 'sale' },
      { label: 'Giỏ hàng cho thuê', to: '/cart-rent', icon: KeyRound, segment: 'rent' },
    ],
  },
  // Khách hàng tách rõ: khách chung công ty (ai cũng chăm sóc) / khách riêng của tôi.
  {
    label: 'Khách hàng',
    dropdown: [
      { label: 'Khách chung công ty', to: '/customers?scope=company', icon: Building2, hint: 'Ai cũng xem & ghi nhật ký chăm sóc' },
      { label: 'Khách riêng của tôi', to: '/customers?scope=mine', icon: UserRound, hint: 'Khách do tôi phụ trách' },
      { label: 'Khách riêng của mọi sale', to: '/customers?scope=personal', icon: UsersRound, privOnly: true },
      { label: 'Tất cả khách hàng', to: '/customers', icon: Contact, dividerBefore: true },
      { label: 'Duyệt yêu cầu nhận khách', to: '/customers?claims=1', icon: HandHelping, adminOnly: true, badge: 'claims' },
    ],
  },
  { label: 'Nhật ký chăm sóc', to: '/care-logs' },
  { label: 'Kho tài liệu', to: '/documents' },
  { label: 'Báo cáo Sale', to: '/kpi' },
  {
    label: 'Thêm',
    dropdown: [
      { label: 'Lịch hẹn', to: '/appointments', icon: CalendarClock },
      { label: 'Nhu cầu khách hàng', to: '/needs', icon: Target },
      { label: 'Quản lý cọc thiện chí', to: '/deposits', icon: ReceiptText },
      { label: 'Quản lý giao dịch / Hoa hồng', to: '/transactions', icon: BarChart2 },
      { label: 'Yêu cầu tạo mới Sale', to: '/sale-management', icon: UserCog },
      { label: 'Quản lý dự án', to: '/project-management', icon: Building2, adminOnly: true },
      { label: 'Quản lý đường / phân khu', to: '/road-zone-management', icon: MapPin, adminOnly: true },
      { label: 'Nhật ký hoạt động', to: '/activity', icon: Activity, adminOnly: true },
      { label: 'Quản lý nhân viên', to: '/users', icon: Users, adminOnly: true },
    ],
  },
]

export default function Navbar() {
  const user = useAuthStore(s => s.user)
  const { unreadCount, setUnreadCount } = useNotificationStore()
  const [openDropdown, setOpenDropdown] = useState<string | null>(null)
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number } | null>(null)
  const [showNotif, setShowNotif] = useState(false)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { data: claimsData } = useQuery({
    queryKey: ['customer-claims'],
    queryFn: () => customersApi.claims('pending'),
    enabled: !!user?.is_admin,
    refetchInterval: 30_000,
  })
  const pendingClaims: number = (claimsData?.data ?? []).length
  const subVisible = (sub: DropdownSubItem) =>
    (!sub.adminOnly || !!user?.is_admin) &&
    (!sub.privOnly || !!user?.is_admin || !!user?.is_manager) &&
    (!sub.segment || !!user?.is_admin || !!user?.is_manager || !user?.segment || user.segment === 'both' || user.segment === sub.segment)
  // Mục con đang mở: khớp cả đường dẫn lẫn tham số (?scope=...).
  const subActive = (sub: DropdownSubItem) => {
    const [p, q = ''] = sub.to.split('?')
    if (p !== location.pathname) return false
    const want = new URLSearchParams(q), cur = new URLSearchParams(location.search)
    return (want.get('scope') ?? '') === (cur.get('scope') ?? '') && (want.get('claims') ?? '') === (cur.get('claims') ?? '')
  }
  const groupActive = (subs: DropdownSubItem[]) => subs.some(s => s.to.split('?')[0] === location.pathname)
  const groupBadge = (subs: DropdownSubItem[]) => subs.some(s => s.badge === 'claims' && subVisible(s)) ? pendingClaims : 0
  const qc = useQueryClient()

  // Thông báo mới (VD sale khác vừa cập nhật/thêm căn) → bật popup ngay góc màn hình cho mọi người cùng
  // biết, và làm mới danh sách Kho sản phẩm để căn vừa cập nhật nhảy lên đầu. Lần tải đầu tiên chỉ ghi
  // nhận mốc (id thông báo mới nhất), không bật lại popup cho các thông báo cũ.
  const lastSeenNotifId = useRef<number | null>(null)
  const prevUnread = useRef<number | null>(null)
  const openNotification = (n: Notification) => {
    if (!n.is_read) markReadMutation.mutate(n.id)
    setShowNotif(false)
    if (n.object_type === 'property') navigate('/properties', { state: { openPropertyId: n.object_id } })
    else if (n.object_type === 'need') navigate('/needs', { state: { openNeedId: n.object_id } })
    else if (n.object_type === 'customer_claim') navigate('/customers', { state: { openClaims: true } })
    else if (n.object_type === 'customer') navigate('/customers', { state: { openCustomerId: n.object_id } })
  }
  const popNewNotifications = async () => {
    const res = await notificationsApi.list({ per_page: 10, unread: '1' })
    const list: Notification[] = res.data ?? []
    const maxId = list.reduce((m, n) => Math.max(m, n.id), 0)
    if (lastSeenNotifId.current === null) { lastSeenNotifId.current = maxId; return }
    const fresh = list.filter(n => n.id > (lastSeenNotifId.current ?? 0)).sort((a, b) => a.id - b.id)
    if (!fresh.length) return
    lastSeenNotifId.current = Math.max(lastSeenNotifId.current, maxId)
    fresh.slice(-3).forEach(n => toast(t => (
      <div className="cursor-pointer max-w-xs" onClick={() => { toast.dismiss(t.id); openNotification(n) }}>
        <p className="text-sm font-semibold text-gray-800">{n.title}</p>
        <p className="text-xs text-gray-600 mt-0.5">{n.message}</p>
        <p className="text-[10px] text-brand mt-1">Bấm để xem</p>
      </div>
    ), { icon: '🔔', duration: 8000, position: 'top-right' }))
    if (fresh.some(n => n.object_type === 'property')) qc.invalidateQueries({ queryKey: ['properties'] })
    qc.invalidateQueries({ queryKey: ['notifications'] })
  }

  useQuery({
    queryKey: ['notif-count'],
    queryFn: async () => {
      const res = await notificationsApi.unreadCount()
      const count: number = res.data.count
      if (prevUnread.current === null || count !== prevUnread.current) await popNewNotifications().catch(() => {})
      prevUnread.current = count
      setUnreadCount(count)
      return count
    },
    refetchInterval: 15_000,
  })

  // Notifications list
  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.list({ per_page: 10 }),
    enabled: showNotif,
  })

  const markReadMutation = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notif-count'] }),
  })

  const markAllMutation = useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSuccess: () => {
      setUnreadCount(0)
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = () => { setOpenDropdown(null); setShowNotif(false); setShowUserMenu(false) }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [])

  const notifications: Notification[] = notifData?.data ?? []

  return (
    <nav className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm">
      <div className="max-w-[1600px] mx-auto px-4">
        <div className="flex items-center h-14 gap-1">
          {/* Hamburger (mobile only) */}
          <button
            className="lg:hidden p-2 -ml-1 text-gray-600 hover:bg-gray-100 rounded-md shrink-0"
            onClick={e => { e.stopPropagation(); setMobileMenuOpen(true) }}
          >
            <Menu size={20} />
          </button>

          {/* Logo */}
          <div className="flex items-center gap-2 mr-4 shrink-0 cursor-pointer" onClick={() => navigate('/dashboard')}>
            <LayoutGrid size={20} className="text-brand" />
            <span className="font-bold text-base text-gray-800 hidden sm:block">QT AGENT</span>
          </div>

          {/* Nav items (desktop) */}
          <div className="hidden lg:flex items-center gap-0.5 overflow-x-auto flex-1 scrollbar-none">
            {NAV_ITEMS.map(item => {
              if (item.adminOnly && !user?.is_admin) return null
              if (!item.dropdown && item.segment && !user?.is_admin && !user?.is_manager && user?.segment && user.segment !== 'both' && user.segment !== item.segment) return null

              if (item.dropdown) {
                const visibleSub = item.dropdown.filter(subVisible)
                if (visibleSub.length === 0) return null
                if (visibleSub.length === 1 && !visibleSub[0].hint) {
                  const only = visibleSub[0]
                  return (
                    <NavLink key={only.to} to={only.to} className={({ isActive }) => `px-3 py-2 text-sm rounded-md whitespace-nowrap transition-colors shrink-0 ${isActive ? 'text-brand font-semibold border-b-2 border-brand rounded-none pb-[calc(0.5rem-2px)]' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'}`}>
                      {only.label}
                    </NavLink>
                  )
                }
                const gBadge = groupBadge(visibleSub)
                return (
                  <div key={item.label} className="relative shrink-0" onClick={e => e.stopPropagation()}>
                    <button
                      className={`relative flex items-center gap-1 px-3 py-2 text-sm whitespace-nowrap transition-colors ${groupActive(visibleSub) ? 'text-brand font-semibold border-b-2 border-brand pb-[calc(0.5rem-2px)]' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50 rounded-md'}`}
                      onClick={e => {
                        if (openDropdown === item.label) {
                          setOpenDropdown(null)
                          return
                        }
                        const rect = e.currentTarget.getBoundingClientRect()
                        const left = Math.min(rect.left, window.innerWidth - 260 - 8)
                        setDropdownPos({ top: rect.bottom + 4, left })
                        setOpenDropdown(item.label)
                      }}
                    >
                      {item.label}
                      {gBadge > 0 && <span className="bg-orange-500 text-white text-[10px] font-bold rounded-full px-1.5 leading-4">{gBadge}</span>}
                      <ChevronDown size={14} className={`transition-transform ${openDropdown === item.label ? 'rotate-180' : ''}`} />
                    </button>
                    {openDropdown === item.label && dropdownPos && createPortal(
                      <div
                        className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-[180px] z-50"
                        style={{ top: dropdownPos.top, left: dropdownPos.left }}
                        onClick={e => e.stopPropagation()}
                      >
                        {visibleSub.map(sub => (
                          <div key={sub.to}>
                            {sub.dividerBefore && <div className="my-1 border-t border-gray-100" />}
                            <button
                              className={`flex items-start gap-2 w-full text-left px-4 py-2 text-sm transition-colors ${subActive(sub) ? 'bg-brand/10 text-brand font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}
                              onClick={() => { navigate(sub.to); setOpenDropdown(null) }}
                            >
                              {sub.icon && <sub.icon size={14} className="mt-0.5 shrink-0" />}
                              <span className="flex-1">
                                <span className="flex items-center gap-2">
                                  {sub.label}
                                  {sub.badge === 'claims' && pendingClaims > 0 && <span className="bg-orange-500 text-white text-[10px] font-bold rounded-full px-1.5 leading-4">{pendingClaims}</span>}
                                </span>
                                {sub.hint && <span className="block text-xs text-gray-400 font-normal">{sub.hint}</span>}
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>,
                      document.body
                    )}
                  </div>
                )
              }

              return (
                <NavLink
                  key={item.to}
                  to={item.to!}
                  className={({ isActive }) =>
                    `px-3 py-2 text-sm rounded-md whitespace-nowrap transition-colors shrink-0 ${
                      isActive
                        ? 'text-brand font-semibold border-b-2 border-brand rounded-none pb-[calc(0.5rem-2px)]'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              )
            })}
          </div>

          {/* Right side */}
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {/* Notifications */}
            <div className="relative" onClick={e => e.stopPropagation()}>
              <button
                className="relative p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-full transition-colors"
                onClick={() => setShowNotif(!showNotif)}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {showNotif && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-white border border-gray-200 rounded-xl shadow-xl z-50">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                    <span className="font-semibold text-sm">Thông báo</span>
                    {unreadCount > 0 && (
                      <button className="text-xs text-brand hover:underline" onClick={() => markAllMutation.mutate()}>
                        Đánh dấu tất cả đã đọc
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-center text-gray-400 py-8 text-sm">Không có thông báo</p>
                    ) : notifications.map(n => (
                      <div
                        key={n.id}
                        className={`flex gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer transition-colors ${!n.is_read ? 'bg-blue-50/50' : ''}`}
                        onClick={() => openNotification(n)}
                      >
                        <div className="w-2 h-2 rounded-full bg-brand mt-1.5 shrink-0 opacity-0 [&.unread]:opacity-100"
                             style={{ opacity: n.is_read ? 0 : 1 }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 leading-tight">{n.title}</p>
                          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                          <p className="text-xs text-gray-400 mt-1">{formatDateTime(n.created_at)} · {formatRelativeTime(n.created_at)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User menu */}
            <div className="relative" onClick={e => e.stopPropagation()}>
              <button
                className="flex items-center gap-2 p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
                onClick={() => setShowUserMenu(!showUserMenu)}
              >
                {user?.avatar ? (
                  <img src={user.avatar} alt={user.name} className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-brand flex items-center justify-center text-white text-xs font-bold">
                    {user?.name?.[0]?.toUpperCase() ?? 'U'}
                  </div>
                )}
                <span className="text-sm text-gray-700 hidden md:block max-w-[120px] truncate">{user?.name}</span>
                <ChevronDown size={14} className="text-gray-400" />
              </button>
              {showUserMenu && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1">
                  <div className="px-4 py-3 border-b border-gray-100">
                    <p className="font-semibold text-sm text-gray-800">{user?.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{user?.email}</p>
                    <p className="text-xs text-brand mt-1">{user?.is_admin ? 'Admin' : user?.is_manager ? 'Quản lý' : 'Nhân viên'}</p>
                  </div>
                  <button
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
                    onClick={() => { window.location.href = window.bdsConfig?.adminUrl + 'profile.php' }}
                  >
                    <User size={14} />
                    Hồ sơ cá nhân
                  </button>
                  <button
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-red-500 hover:bg-red-50 transition-colors"
                    onClick={() => { window.location.href = window.bdsConfig?.siteUrl + '/wp-login.php?action=logout' }}
                  >
                    <LogOut size={14} />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile nav drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-white shadow-2xl flex flex-col animate-drawer-in-left">
            <div className="flex items-center justify-between px-4 h-14 border-b border-gray-200 shrink-0">
              <div className="flex items-center gap-2">
                <LayoutGrid size={20} className="text-brand" />
                <span className="font-bold text-base text-gray-800">QT AGENT</span>
              </div>
              <button
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
              {NAV_ITEMS.map(item => {
                if (item.adminOnly && !user?.is_admin) return null
                if (!item.dropdown && item.segment && !user?.is_admin && !user?.is_manager && user?.segment && user.segment !== 'both' && user.segment !== item.segment) return null

                if (item.dropdown) {
                  const visibleSub = item.dropdown.filter(subVisible)
                  if (visibleSub.length === 0) return null
                  return (
                    <div key={item.label}>
                      <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wide">{item.label}</p>
                      {visibleSub.map(sub => (
                        <button
                          key={sub.to}
                          onClick={() => { navigate(sub.to); setMobileMenuOpen(false) }}
                          className={`flex items-center gap-2.5 w-full text-left px-4 py-2.5 text-sm ${subActive(sub) ? 'text-brand font-semibold bg-blue-50' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          {sub.icon && <sub.icon size={16} />}
                          {sub.label}
                          {sub.badge === 'claims' && pendingClaims > 0 && <span className="bg-orange-500 text-white text-[10px] font-bold rounded-full px-1.5 leading-4">{pendingClaims}</span>}
                        </button>
                      ))}
                    </div>
                  )
                }

                return (
                  <NavLink
                    key={item.to}
                    to={item.to!}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center px-4 py-2.5 text-sm ${isActive ? 'text-brand font-semibold bg-blue-50' : 'text-gray-600 hover:bg-gray-50'}`
                    }
                  >
                    {item.label}
                  </NavLink>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </nav>
  )
}
