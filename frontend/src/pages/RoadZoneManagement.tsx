import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { roadsApi, zonesApi, parseError } from '@/lib/api'
import EmptyState from '@/components/ui/EmptyState'
import LoadingState from '@/components/ui/LoadingState'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

type ListItem = { id: number; name: string; property_count: number }
type FormData = { name: string }

type Api = {
  list: () => Promise<{ data: ListItem[] }>
  create: (data: FormData) => Promise<unknown>
  update: (id: number, data: FormData) => Promise<unknown>
  delete: (id: number) => Promise<unknown>
}

// Đường/Phân khu trước là ô nhập tự do trên form nhà bán, nay chuyển thành kho dữ liệu tên cố định
// (giống Dự án) để nhân viên chỉ chọn chứ không gõ lại — trang này dùng chung 1 component cho cả 2
// danh sách vì cấu trúc và thao tác CRUD giống hệt nhau.
function MasterList({ api, queryKey, entityLabel, placeholder, deleteWarning }: {
  api: Api; queryKey: string; entityLabel: string; placeholder: string; deleteWarning: string
}) {
  const [openForm, setOpenForm] = useState(false)
  const [editing, setEditing] = useState<ListItem | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: [queryKey],
    queryFn: () => api.list(),
  })
  const items: ListItem[] = data?.data ?? []

  const { register, handleSubmit, reset, formState: { errors } } = useForm<FormData>()

  const saveMutation = useMutation({
    mutationFn: (d: FormData) => editing ? api.update(editing.id, d) : api.create(d),
    onSuccess: () => {
      toast.success(editing ? 'Cập nhật thành công!' : 'Thêm mới thành công!')
      qc.invalidateQueries({ queryKey: [queryKey] })
      setOpenForm(false); setEditing(null); reset()
    },
    onError: (err) => toast.error(parseError(err).message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(id),
    onSuccess: () => { toast.success('Đã xóa!'); qc.invalidateQueries({ queryKey: [queryKey] }); setDeleteId(null) },
    onError: () => toast.error('Không thể xóa!'),
  })

  const handleEdit = (item: ListItem) => { setEditing(item); reset({ name: item.name }); setOpenForm(true) }
  const handleAdd = () => { setEditing(null); reset({ name: '' }); setOpenForm(true) }

  return (
    <div>
      <div className="flex justify-end mb-3">
        <button className="btn-primary" onClick={handleAdd}>
          <Plus size={16} /> Thêm {entityLabel.toLowerCase()}
        </button>
      </div>

      <div className="bds-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                {[`Tên ${entityLabel.toLowerCase()}`, 'Số căn', 'Thao tác'].map(h => (
                  <th key={h} className="table-header">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={3}><LoadingState /></td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={3}><EmptyState message={`Chưa có ${entityLabel.toLowerCase()} nào`} /></td></tr>
              ) : items.map(item => (
                <tr key={item.id} className="table-row">
                  <td className="table-cell font-medium">{item.name}</td>
                  <td className="table-cell text-gray-500">{item.property_count}</td>
                  <td className="table-cell">
                    <div className="flex gap-2">
                      <button className="text-xs text-blue-500 hover:underline" onClick={() => handleEdit(item)}>Sửa</button>
                      <button className="text-xs text-red-500 hover:underline" onClick={() => setDeleteId(item.id)}>Xóa</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={openForm}
        onClose={() => { setOpenForm(false); setEditing(null) }}
        title={editing ? `Cập nhật ${entityLabel.toLowerCase()}` : `Thêm ${entityLabel.toLowerCase()} mới`}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => { setOpenForm(false); setEditing(null) }}>Hủy</button>
            <button className="btn-primary" onClick={handleSubmit(d => saveMutation.mutate(d))} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu'}
            </button>
          </>
        }
      >
        <form onSubmit={e => e.preventDefault()}>
          <label className="label">Tên {entityLabel.toLowerCase()} <span className="text-red-500">*</span></label>
          <input className="input w-full" {...register('name', { required: true })} placeholder={placeholder} />
          {errors.name && <p className="text-red-500 text-xs mt-1">Bắt buộc nhập</p>}
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        loading={deleteMutation.isPending}
        message={deleteWarning}
      />
    </div>
  )
}

export default function RoadZoneManagement() {
  const [tab, setTab] = useState<'road' | 'zone'>('road')

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Quản lý đường / phân khu</h1>
      </div>

      <div className="tab-nav mb-4">
        <button className={`tab-item ${tab === 'road' ? 'active' : ''}`} onClick={() => setTab('road')}>Đường</button>
        <button className={`tab-item ${tab === 'zone' ? 'active' : ''}`} onClick={() => setTab('zone')}>Phân khu</button>
      </div>

      {tab === 'road' ? (
        <MasterList
          api={roadsApi} queryKey="roads" entityLabel="Đường" placeholder="VD: Vĩnh Tiến 1"
          deleteWarning="Bạn có chắc muốn xóa tên đường này? Các căn đang gắn tên đường này sẽ không bị xóa."
        />
      ) : (
        <MasterList
          api={zonesApi} queryKey="zones" entityLabel="Phân khu" placeholder="VD: Phân khu The Rainbow"
          deleteWarning="Bạn có chắc muốn xóa phân khu này? Các căn đang gắn phân khu này sẽ không bị xóa."
        />
      )}
    </div>
  )
}
