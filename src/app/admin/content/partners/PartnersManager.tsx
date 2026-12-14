'use client'

/**
 * @컴포넌트: PartnersManager
 * @설명: 도입 기관 목록 — 추가·수정·삭제·보임/숨김. FAQ 관리 화면과 같은 방식(실패하면 화면을 바꾸지 않는다).
 */

import { useState, useTransition } from 'react'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { Plus, Pencil, Trash2, X } from 'lucide-react'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import type { AdminActionResult } from '@/app/admin/_lib/adminActionResult'

export interface OrgRow {
  id: string
  name: string
  url: string | null
  is_visible: boolean
  order_index: number
}

interface Props {
  orgs: OrgRow[]
  onCreate: (name: string, url: string) => Promise<AdminActionResult<OrgRow>>
  onUpdate: (id: string, name: string, url: string) => Promise<AdminActionResult>
  onDelete: (id: string) => Promise<AdminActionResult>
  onToggle: (id: string, visible: boolean) => Promise<AdminActionResult>
}

const INPUT = 'mt-1 w-full bg-paper border border-rule rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark'
const EMPTY = { name: '', url: '' }

/** 기관 이름·홈페이지 주소 입력 두 칸 */
function OrgFields({ value, onChange }: { value: typeof EMPTY; onChange: (v: typeof EMPTY) => void }) {
  return (
    <>
      <label className="block text-xs text-ink-faint">
        기관 이름 <span className="text-danger">*</span>
        <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} className={INPUT} placeholder="예: ○○시청 ○○과" autoFocus />
      </label>
      <label className="block text-xs text-ink-faint">
        홈페이지 주소 (선택 · 넣으면 이름을 누를 때 새 창으로 열림)
        <input value={value.url} onChange={(e) => onChange({ ...value, url: e.target.value })} className={INPUT} placeholder="https://" inputMode="url" />
      </label>
    </>
  )
}

export default function PartnersManager({ orgs, onCreate, onUpdate, onDelete, onToggle }: Props) {
  const [items, setItems] = useState<OrgRow[]>(orgs)
  const confirm = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [showNew, setShowNew] = useState(false)
  const [newForm, setNewForm] = useState(EMPTY)

  function handleUpdate(id: string) {
    if (!form.name.trim()) return
    startTransition(async () => {
      const res = await runAdminAction('도입 기관 수정', () => onUpdate(id, form.name, form.url))
      if (res.status !== 'ok') return
      setItems((prev) => prev.map((o) => (o.id === id ? { ...o, name: form.name.trim(), url: form.url.trim() || null } : o)))
      setEditingId(null)
    })
  }

  function handleCreate() {
    if (!newForm.name.trim()) return
    startTransition(async () => {
      const res = await runAdminAction('도입 기관 추가', () => onCreate(newForm.name, newForm.url))
      if (res.status !== 'ok') return
      const created = res.created
      if (created) setItems((prev) => [...prev, created])
      setNewForm(EMPTY)
      setShowNew(false)
    })
  }

  async function handleDelete(o: OrgRow) {
    if (!(await confirm({ title: '이 기관을 도입 기관에서 지울까요?', rows: [{ label: '기관', value: o.name }], body: '기관 도입 화면에서 바로 사라지며 되돌릴 수 없습니다.', action: '기관 삭제', danger: true }))) return
    startTransition(async () => {
      const res = await runAdminAction('도입 기관 삭제', () => onDelete(o.id))
      if (res.status === 'ok') setItems((prev) => prev.filter((x) => x.id !== o.id))
    })
  }

  function handleToggle(o: OrgRow) {
    if (isPending) return
    const next = !o.is_visible
    startTransition(async () => {
      const res = await runAdminAction('보임/숨김 변경', () => onToggle(o.id, next))
      if (res.status === 'ok') setItems((prev) => prev.map((x) => (x.id === o.id ? { ...x, is_visible: next } : x)))
    })
  }

  return (
    <div className="space-y-3">
      {isPending && <p className="text-xs text-mark">저장 중…</p>}
      {items.length === 0 && !showNew && (
        <p className="text-sm text-ink-faint">아직 넣은 기관이 없습니다. 지금은 기관 도입 화면에 「도입 기관」 칸이 나오지 않습니다.</p>
      )}

      {items.map((o) =>
        editingId === o.id ? (
          <div key={o.id} className="border border-rule bg-paper-raised rounded-card p-4 space-y-3">
            <OrgFields value={form} onChange={setForm} />
            <div className="flex gap-2">
              <button onClick={() => handleUpdate(o.id)} disabled={isPending || !form.name.trim()} className="text-xs bg-mark text-white font-semibold px-3 py-1.5 rounded-lg hover:brightness-95 disabled:opacity-50">저장</button>
              <button onClick={() => setEditingId(null)} className="flex items-center gap-1.5 text-xs text-ink-soft border border-rule px-3 py-1.5 rounded-lg hover:text-ink"><X size={12} /> 취소</button>
            </div>
          </div>
        ) : (
          <div key={o.id} className="border border-rule bg-paper-raised rounded-card p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-sm font-medium break-keep ${o.is_visible ? 'text-ink' : 'text-ink-faint'}`}>{o.name}</p>
              <p className="text-xs text-ink-faint mt-1 truncate">{o.url ?? '홈페이지 주소 없음'}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => handleToggle(o)}
                disabled={isPending}
                title={o.is_visible ? '누르면 숨김' : '누르면 보임'}
                className={`text-[10px] font-semibold px-2 py-1 rounded-full border disabled:opacity-50 ${o.is_visible ? 'text-ok bg-ok-soft border-ok/20' : 'text-ink-soft bg-paper-shade border-rule'}`}
              >
                {o.is_visible ? '보임' : '숨김'}
              </button>
              <button onClick={() => { setEditingId(o.id); setForm({ name: o.name, url: o.url ?? '' }); setShowNew(false) }} title="수정" aria-label={`${o.name} 수정`} className="p-1.5 text-ink-faint hover:text-ink rounded-lg hover:bg-paper-shade"><Pencil size={13} /></button>
              <button onClick={() => handleDelete(o)} title="삭제" aria-label={`${o.name} 삭제`} className="p-1.5 text-ink-faint hover:text-danger rounded-lg hover:bg-danger-soft"><Trash2 size={13} /></button>
            </div>
          </div>
        ),
      )}

      {showNew ? (
        <div className="border border-mark/30 bg-mark/5 rounded-xl p-4 space-y-3">
          <OrgFields value={newForm} onChange={setNewForm} />
          <div className="flex gap-2">
            <button onClick={handleCreate} disabled={isPending || !newForm.name.trim()} className="text-xs bg-mark text-white font-semibold px-3 py-1.5 rounded-lg hover:brightness-95 disabled:opacity-50">기관 추가</button>
            <button onClick={() => { setShowNew(false); setNewForm(EMPTY) }} className="flex items-center gap-1.5 text-xs text-ink-soft border border-rule px-3 py-1.5 rounded-lg hover:text-ink"><X size={12} /> 취소</button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => { setShowNew(true); setEditingId(null) }}
          className="w-full flex items-center justify-center gap-2 py-3 border border-dashed border-rule rounded-xl text-sm text-ink-faint hover:text-ink-soft hover:border-mark/40"
        >
          <Plus size={15} /> 기관 추가
        </button>
      )}
    </div>
  )
}
