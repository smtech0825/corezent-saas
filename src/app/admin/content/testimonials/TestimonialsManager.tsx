'use client'

/**
 * @컴포넌트: TestimonialsManager
 * @설명: 고객 후기(Testimonials) CRUD 관리 — 아바타 파일 업로드 포함
 */

import { useState, useTransition, useRef } from 'react'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { Plus, Pencil, Trash2, X, Star, Upload, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import type { AdminActionResult } from '@/app/admin/_lib/adminActionResult'

const BUCKET = 'testimonial-avatars'

interface Testimonial {
  id: string
  quote: string
  author_name: string
  author_title: string
  author_avatar: string | null
  rating: number
  is_published: boolean
}

interface Props {
  items: Testimonial[]
  onCreate: (data: Omit<Testimonial, 'id'>) => Promise<AdminActionResult<Testimonial>>
  onUpdate: (id: string, data: Omit<Testimonial, 'id'>) => Promise<AdminActionResult>
  onDelete: (id: string) => Promise<AdminActionResult>
  onTogglePublish: (id: string, published: boolean) => Promise<AdminActionResult>
}

const emptyForm = {
  quote: '',
  author_name: '',
  author_title: '',
  author_avatar: '',
  rating: 5,
  is_published: true,
}

// ─── 아바타 업로드 컴포넌트 ───────────────────────────────────────────
function AvatarUpload({
  value,
  onChange,
}: {
  value: string
  onChange: (url: string) => void
}) {
  const supabase = createClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    // 2MB 제한
    if (file.size > 2 * 1024 * 1024) {
      setError('파일은 2MB 이하여야 합니다.')
      return
    }

    setError(null)
    setUploading(true)

    const ext = file.name.split('.').pop()
    const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { upsert: false })

    if (uploadErr) {
      // 원문은 영문이라 화면에 내보내지 않는다. 사유는 브라우저 기록에만 남긴다.
      console.error('[testimonials] 사진 업로드 실패:', uploadErr.message)
      setError('사진 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.')
      setUploading(false)
      return
    }

    const { data: { publicUrl } } = supabase.storage.from(BUCKET).getPublicUrl(path)
    onChange(publicUrl)
    setUploading(false)
    // input 초기화 (같은 파일 재선택 가능)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function handleRemove() {
    onChange('')
  }

  return (
    <div className="flex items-center gap-4">
      {/* 프리뷰 */}
      <div className="relative shrink-0">
        {value ? (
          <>
            <img
              src={value}
              alt="아바타"
              className="w-16 h-16 rounded-full object-cover border-2 border-rule"
            />
            <button
              type="button"
              onClick={handleRemove}
              title="아바타 이미지 제거"
              aria-label="아바타 이미지 제거"
              className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-danger flex items-center justify-center hover:brightness-95 transition-colors"
            >
              <X size={10} className="text-white" />
            </button>
          </>
        ) : (
          <div className="w-16 h-16 rounded-full bg-paper border-2 border-dashed border-rule flex items-center justify-center">
            {uploading ? (
              <Loader2 size={18} className="text-mark animate-spin" />
            ) : (
              <Upload size={16} className="text-ink-faint" />
            )}
          </div>
        )}
      </div>

      {/* 업로드 버튼 */}
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-2 text-xs bg-paper-shade hover:brightness-95 text-ink-soft hover:text-ink font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
        >
          {uploading ? (
            <><Loader2 size={12} className="animate-spin" /> 업로드 중…</>
          ) : (
            <><Upload size={12} /> {value ? '사진 변경' : '사진 업로드'}</>
          )}
        </button>
        <p className="text-[10px] text-ink-faint">JPG, PNG, WebP · 최대 2MB</p>
        {error && <p className="text-[10px] text-danger">{error}</p>}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={handleFile}
      />
    </div>
  )
}

// ─── 모듈 레벨 상수 — 리렌더링 시 포커스 손실 방지 ───────────────────────
const inputCls =
  'w-full bg-paper border border-rule rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark'

// ─── FormFields — 컴포넌트 외부에 정의하여 unmount/remount 방지 ──────────
function FormFields({
  f,
  setF,
}: {
  f: typeof emptyForm
  setF: (v: typeof emptyForm) => void
}) {
  return (
    <div className="space-y-3">
      <textarea
        value={f.quote}
        onChange={(e) => setF({ ...f, quote: e.target.value })}
        rows={3}
        placeholder="고객 후기 내용"
        className="w-full bg-paper border border-rule rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark resize-none"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          value={f.author_name}
          onChange={(e) => setF({ ...f, author_name: e.target.value })}
          placeholder="작성자 이름"
          className={inputCls}
        />
        <input
          value={f.author_title}
          onChange={(e) => setF({ ...f, author_title: e.target.value })}
          placeholder="작성자 직함 (예: ACME CEO)"
          className={inputCls}
        />
      </div>

      {/* 아바타 파일 업로드 */}
      <div className="bg-paper border border-rule rounded-lg p-3">
        <p className="text-[10px] text-ink-faint mb-2 uppercase tracking-wider font-semibold">
          프로필 사진
        </p>
        <AvatarUpload
          value={f.author_avatar}
          onChange={(url) => setF({ ...f, author_avatar: url })}
        />
      </div>

      <div className="flex items-center gap-3">
        {/* 별 버튼 5개 묶음 — 가리킬 입력칸이 하나가 아니라 묶음 자체에 이름을 준다 */}
        <span className="text-xs text-ink-faint" id="tm-rating-label">평점</span>
        <div className="flex gap-1" role="group" aria-labelledby="tm-rating-label">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setF({ ...f, rating: n })}
              title={`평점 ${n}점`}
              aria-label={`평점 ${n}점`}
            >
              <Star
                size={16}
                className={
                  n <= f.rating
                    ? 'text-mark fill-current'
                    : 'text-rule'
                }
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── 메인 컴포넌트 ────────────────────────────────────────────────────
export default function TestimonialsManager({
  items: initItems,
  onCreate,
  onUpdate,
  onDelete,
  onTogglePublish,
}: Props) {
  const [items, setItems] = useState<Testimonial[]>(initItems)
  const confirm = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [newForm, setNewForm] = useState(emptyForm)

  function startEdit(t: Testimonial) {
    setEditingId(t.id)
    setForm({
      quote: t.quote,
      author_name: t.author_name,
      author_title: t.author_title,
      author_avatar: t.author_avatar ?? '',
      rating: t.rating,
      is_published: t.is_published,
    })
    setShowNew(false)
  }

  async function handleUpdate(id: string) {
    startTransition(async () => {
      // 실패하면 편집 상태를 닫지 않는다 — 작성 중이던 내용이 날아가면 안 된다.
      const res = await runAdminAction('고객 후기 수정', () => onUpdate(id, { ...form, author_avatar: form.author_avatar || null }))
      if (res.status !== 'ok') return
      setItems((prev) => prev.map((t) => (t.id === id ? { ...t, ...form } : t)))
      setEditingId(null)
    })
  }

  async function handleCreate() {
    if (!newForm.quote.trim() || !newForm.author_name.trim()) return
    startTransition(async () => {
      const res = await runAdminAction('고객 후기 추가', () => onCreate({ ...newForm, author_avatar: newForm.author_avatar || null }))
      if (res.status !== 'ok') return
      const created = res.created
      if (created) setItems((prev) => [...prev, created])
      setNewForm(emptyForm)
      setShowNew(false)
    })
  }

  async function handleDelete(id: string, authorName: string) {
    if (!(await confirm({ title: '이 고객 후기를 삭제할까요?', rows: [{ label: '작성자', value: authorName }], body: '랜딩 페이지에서 바로 사라지며 되돌릴 수 없습니다.', action: '후기 삭제', danger: true }))) return
    startTransition(async () => {
      // 서버가 실패하면 목록에서 지우지 않는다 — 지워지면 삭제된 것으로 오해한다.
      const res = await runAdminAction('고객 후기 삭제', () => onDelete(id))
      if (res.status !== 'ok') return
      setItems((prev) => prev.filter((t) => t.id !== id))
    })
  }

  async function handleToggle(id: string) {
    // 연타 방지 — 처리 중에는 아무것도 받지 않는다(버튼도 비활성이지만 한 번 더 막는다).
    if (isPending) return
    // 되돌릴 기준은 "직전에 눌렀을 때의 값"이 아니라 지금 서버에 남아 있는 값이다.
    const serverValue = items.find((t) => t.id === id)?.is_published
    if (serverValue === undefined) return
    const next = !serverValue

    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, is_published: next } : t)))
    startTransition(async () => {
      // 실패하면 화면 표시를 서버 값으로 되돌린다.
      const res = await runAdminAction('게시 상태 변경', () => onTogglePublish(id, next))
      if (res.status !== 'ok') setItems((prev) => prev.map((t) => (t.id === id ? { ...t, is_published: serverValue } : t)))
    })
  }

  return (
    <div className="space-y-3">
      {isPending && <p className="text-xs text-mark">저장 중…</p>}

      {items.map((t) => (
        <div
          key={t.id}
          className="border border-rule bg-paper-raised rounded-card overflow-hidden"
        >
          {editingId === t.id ? (
            <div className="p-4 space-y-3">
              <FormFields f={form} setF={setForm} />
              <div className="flex gap-2">
                <button
                  onClick={() => handleUpdate(t.id)}
                  disabled={isPending}
                  className="flex items-center gap-1.5 text-xs bg-mark text-white font-semibold px-3 py-1.5 rounded-lg hover:brightness-95 disabled:opacity-50 transition-colors"
                >
                  저장
                </button>
                <button
                  onClick={() => setEditingId(null)}
                  className="flex items-center gap-1.5 text-xs text-ink-soft border border-rule px-3 py-1.5 rounded-lg hover:text-ink transition-colors"
                >
                  <X size={12} /> 취소
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                {t.author_avatar ? (
                  <img
                    src={t.author_avatar}
                    alt={t.author_name}
                    className="w-9 h-9 rounded-full object-cover border border-rule shrink-0 mt-0.5"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-paper-shade flex items-center justify-center shrink-0 mt-0.5">
                    <span className="text-[10px] font-bold text-ink-faint">
                      {t.author_name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex gap-0.5 mb-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        size={11}
                        className={
                          n <= (t.rating ?? 5)
                            ? 'text-mark fill-current'
                            : 'text-rule'
                        }
                      />
                    ))}
                  </div>
                  <p
                    className={`text-sm italic line-clamp-2 ${t.is_published ? 'text-ink-soft' : 'text-ink-faint'}`}
                  >
                    &ldquo;{t.quote}&rdquo;
                  </p>
                  <p className="text-xs text-ink-faint mt-1.5">
                    {t.author_name} · {t.author_title}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => handleToggle(t.id)}
                  disabled={isPending}
                  className={`text-[10px] font-semibold px-2 py-1 rounded-full border transition-colors disabled:opacity-50 ${t.is_published ? 'text-ok bg-ok-soft border-ok/20' : 'text-ink-soft bg-paper-shade border-rule'}`}
                >
                  {t.is_published ? '게시됨' : '초안'}
                </button>
                <button
                  onClick={() => startEdit(t)}
                  title="후기 수정"
                  aria-label="후기 수정"
                  className="p-1.5 text-ink-faint hover:text-ink rounded-lg hover:bg-paper-shade transition-colors"
                >
                  <Pencil size={13} />
                </button>
                <button
                  onClick={() => handleDelete(t.id, t.author_name)}
                  title="후기 삭제"
                  aria-label="후기 삭제"
                  className="p-1.5 text-ink-faint hover:text-danger rounded-lg hover:bg-danger-soft transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {showNew ? (
        <div className="border border-mark/30 bg-mark/5 rounded-xl p-4 space-y-3">
          <FormFields f={newForm} setF={setNewForm} />
          <div className="flex gap-2">
            <button
              onClick={handleCreate}
              disabled={
                isPending || !newForm.quote.trim() || !newForm.author_name.trim()
              }
              className="flex items-center gap-1.5 text-xs bg-mark text-white font-semibold px-3 py-1.5 rounded-lg hover:brightness-95 disabled:opacity-50 transition-colors"
            >
              고객 후기 추가
            </button>
            <button
              onClick={() => {
                setShowNew(false)
                setNewForm(emptyForm)
              }}
              className="flex items-center gap-1.5 text-xs text-ink-soft border border-rule px-3 py-1.5 rounded-lg hover:text-ink transition-colors"
            >
              <X size={12} /> 취소
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => {
            setShowNew(true)
            setEditingId(null)
          }}
          className="w-full flex items-center justify-center gap-2 py-3 border border-dashed border-rule rounded-xl text-sm text-ink-faint hover:text-ink-soft hover:border-mark/30 transition-colors"
        >
          <Plus size={15} /> 새 고객 후기 추가
        </button>
      )}
    </div>
  )
}
