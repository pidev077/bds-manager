import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, ImagePlus, X, Globe } from 'lucide-react'
import { projectsApi, parseError } from '@/lib/api'
import type { Project } from '@/types'
import EmptyState from '@/components/ui/EmptyState'
import LoadingState from '@/components/ui/LoadingState'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'

type FormData = { name: string; web_description?: string; video_url?: string; is_published?: boolean }
type StagedImage = { file: File; url: string }

export default function ProjectManagement() {
  const [openForm, setOpenForm] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  // Dự án mới chưa có id để upload — giữ file tạm ở đây (kèm object URL để preview), đẩy lên thật
  // ngay sau khi tạo xong (xem uploadPendingImages/saveMutation), giống cách làm ở Kho sản phẩm.
  const [pendingImages, setPendingImages] = useState<StagedImage[]>([])
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list(),
  })
  const projects: Project[] = data?.data ?? []

  const { register, handleSubmit, reset, formState: { errors } } = useForm<FormData>()

  const uploadImageMutation = useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => {
      const fd = new FormData()
      fd.append('file', file)
      return projectsApi.uploadImage(id, fd)
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['projects'] })
      setEditing(prev => (prev && prev.id === res.data.id ? res.data : prev))
    },
    onError: () => toast.error('Tải ảnh lên thất bại!'),
  })

  const deleteImageMutation = useMutation({
    mutationFn: ({ id, url }: { id: number; url: string }) => projectsApi.deleteImage(id, url),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['projects'] })
      setEditing(prev => (prev && prev.id === res.data.id ? res.data : prev))
    },
    onError: () => toast.error('Xóa ảnh thất bại!'),
  })

  const addPendingImages = (files: FileList) => {
    const staged = Array.from(files).map(file => ({ file, url: URL.createObjectURL(file) }))
    setPendingImages(prev => [...prev, ...staged])
  }
  const removePendingImage = (index: number) => {
    setPendingImages(prev => {
      URL.revokeObjectURL(prev[index].url)
      return prev.filter((_, i) => i !== index)
    })
  }
  const clearPendingImages = () => {
    pendingImages.forEach(f => URL.revokeObjectURL(f.url))
    setPendingImages([])
  }
  const uploadPendingImages = async (id: number) => {
    for (const { file } of pendingImages) {
      const fd = new FormData(); fd.append('file', file)
      await projectsApi.uploadImage(id, fd)
    }
  }

  const saveMutation = useMutation({
    mutationFn: async (d: FormData) => {
      if (editing) return projectsApi.update(editing.id, d)
      const created = await projectsApi.create(d)
      await uploadPendingImages(created.data.id)
      return created
    },
    onSuccess: () => {
      toast.success(editing ? 'Cập nhật thành công!' : 'Thêm mới thành công!')
      qc.invalidateQueries({ queryKey: ['projects'] })
      setOpenForm(false); setEditing(null); reset(); clearPendingImages()
    },
    onError: (err) => toast.error(parseError(err).message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => projectsApi.delete(id),
    onSuccess: () => { toast.success('Đã xóa!'); qc.invalidateQueries({ queryKey: ['projects'] }); setDeleteId(null) },
    onError: () => toast.error('Không thể xóa!'),
  })

  const handleEdit = (p: Project) => {
    setEditing(p)
    reset({ name: p.name, web_description: p.web_description ?? '', video_url: p.video_url ?? '', is_published: p.is_published })
    setOpenForm(true)
  }
  const handleAdd = () => {
    setEditing(null)
    reset({ name: '', web_description: '', video_url: '', is_published: false })
    clearPendingImages()
    setOpenForm(true)
  }
  const handleCloseForm = () => { setOpenForm(false); setEditing(null); clearPendingImages() }

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Quản lý dự án</h1>
        <button className="btn-primary" onClick={handleAdd}>
          <Plus size={16} /> Thêm dự án
        </button>
      </div>

      <div className="bds-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                {['Dự án', 'Số căn', 'Website', 'Thao tác'].map(h => (
                  <th key={h} className="table-header">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={4}><LoadingState /></td></tr>
              ) : projects.length === 0 ? (
                <tr><td colSpan={4}><EmptyState message="Chưa có dự án nào" /></td></tr>
              ) : projects.map(p => (
                <tr key={p.id} className="table-row">
                  <td className="table-cell font-medium">
                    <div className="flex items-center gap-2">
                      {p.images && p.images.length > 0 && (
                        <img src={p.images[0]} alt="" className="w-8 h-8 rounded object-cover border border-gray-200 shrink-0" />
                      )}
                      {p.name}
                    </div>
                  </td>
                  <td className="table-cell text-gray-500">{p.property_count}</td>
                  <td className="table-cell">
                    {p.is_published ? (
                      <span className="inline-flex items-center gap-1 text-xs text-green-600"><Globe size={12} /> Đang hiển thị</span>
                    ) : (
                      <span className="text-xs text-gray-400">Chưa đăng</span>
                    )}
                  </td>
                  <td className="table-cell">
                    <div className="flex gap-2">
                      <button className="text-xs text-blue-500 hover:underline" onClick={() => handleEdit(p)}>Sửa</button>
                      <button className="text-xs text-red-500 hover:underline" onClick={() => setDeleteId(p.id)}>Xóa</button>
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
        onClose={handleCloseForm}
        title={editing ? 'Cập nhật dự án' : 'Thêm dự án mới'}
        size="md"
        footer={
          <>
            <button className="btn-secondary" onClick={handleCloseForm}>Hủy</button>
            <button className="btn-primary" onClick={handleSubmit(d => saveMutation.mutate(d))} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Đang lưu...' : 'Lưu'}
            </button>
          </>
        }
      >
        <form onSubmit={e => e.preventDefault()} className="space-y-3">
          <div>
            <label className="label">Tên dự án <span className="text-red-500">*</span></label>
            <input className="input w-full" {...register('name', { required: true })} placeholder="VD: Vinhomes Ocean Park" />
            {errors.name && <p className="text-red-500 text-xs mt-1">Bắt buộc nhập</p>}
          </div>

          <div className="form-section-header">Giao diện đăng lên web</div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...register('is_published')} />
            Hiển thị dự án này trên trang "Danh sách dự án" công khai
          </label>

          <div>
            <label className="label">Mô tả dự án</label>
            <textarea className="input w-full" rows={3} {...register('web_description')} placeholder="Nội dung giới thiệu dự án hiển thị công khai..." />
          </div>

          <div>
            <label className="label">Video / Link video Youtube, Tiktok...</label>
            <input className="input w-full" {...register('video_url')} placeholder="https://..." />
          </div>

          <div>
            <p className="text-xs font-medium text-gray-600 mb-1.5">Hình ảnh dự án</p>
            <div className="flex flex-wrap gap-2 mb-2">
              {editing && (editing.images ?? []).map(url => (
                <div key={url} className="relative group">
                  <img src={url} alt="" className="w-16 h-16 object-cover rounded border border-gray-200" />
                  <button
                    type="button"
                    className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 text-red-500 border border-gray-200 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => editing && deleteImageMutation.mutate({ id: editing.id, url })}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {!editing && pendingImages.map((img, i) => (
                <div key={img.url} className="relative group">
                  <img src={img.url} alt="" className="w-16 h-16 object-cover rounded border border-gray-200" />
                  <button
                    type="button"
                    className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 text-red-500 border border-gray-200 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => removePendingImage(i)}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {(editing ? (editing.images ?? []).length === 0 : pendingImages.length === 0) && (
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
                    Array.from(files).forEach(file => uploadImageMutation.mutate({ id: editing.id, file }))
                  } else {
                    addPendingImages(files)
                  }
                  e.target.value = ''
                }}
              />
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        loading={deleteMutation.isPending}
        message="Bạn có chắc muốn xóa dự án này? Các căn đang gắn dự án này sẽ không bị xóa."
      />
    </div>
  )
}
