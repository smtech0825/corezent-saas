'use client'

/**
 * @컴포넌트: CasesManager
 * @설명: 실제 도입 사례 목록 — 추가·수정·삭제·보임/숨김(front_org_cases, 마이그레이션 071).
 *        도입 기관 목록(PartnersManager)과 같은 방식 — 실패하면 화면을 바꾸지 않는다.
 */

import { useState, useTransition } from 'react'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { Plus, Pencil, Trash2, X } from 'lucide-react'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import type { AdminActionResult } from '@/app/admin/_lib/adminActionResult'

export interface CaseRow {
  id: string
  org_name: string
  title: string
  body: string
  result: string | null
  is_visible: boolean
  order_index: number
}

export type CaseInput = { org_name: string; title: string; body: string; result: string }

interface Props {
  cases: CaseRow[]
  onCreate: (v: CaseInput) => Promise<AdminActionResult<CaseRow>>
  onUpdate: (id: string, v: CaseInput) => Promise<AdminActionResult>
  onDelete: (id: string) => Promise<AdminActionResult>
  onToggle: (id: string, visible: boolean) => Promise<AdminActionResult>
}

const INPUT = 'mt-1 w-full bg-paper border border-rule rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark'
const EMPTY: CaseInput = { org_name: '', title: '', body: '', result: '' }
const filled = (v: CaseInput) => !!(v.org_name.trim() && v.title.trim() && v.body.trim())

/** 사례 입력 네 칸 */
function CaseFields({ value, onChange }: { value: CaseInput; onChange: (v: CaseInput) => void }) {
  const set = (k: keyof CaseInput) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value })
  return (
    <>
      <label className="block text-xs text-ink-faint">
        기관 이름 <span className="text-danger">*</span>
        <input value={value.org_name} onChange={set('org_name')} className={INPUT} placeholder="예: ○○시 예산팀 (공개를 허락받은 표기 그대로)" autoFocus />
      </label>
      <label className="block text-xs text-ink-faint">
        업무 <span className="text-danger">*</span>
        <input value={value.title} onChange={set('title')} className={INPUT} placeholder="예: 예산 편성 산출내역서" />
      </label>
      <label className="block text-xs text-ink-faint">
        어떻게 썼나 <span className="text-danger">*</span>
        <textarea value={value.body} onChange={set('body')} className={INPUT} rows={3} placeholder="2~3줄로 적어 주세요" />
      </label>
      <label className="block text-xs text-ink-faint">
        달라진 점 (선택 · 한 줄)
        <input value={value.result} onChange={set('result')} className={INPUT} placeholder="기관이 확인해 준 내용만 적어 주세요" />
      </label>
    </>
  )
}

export default function CasesManager({ cases, onCreate, onUpdate, onDelete, onToggle }: Props) {
  const [items, setItems] = useState<CaseRow[]>(cases)
  const confirm = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<CaseInput>(EMPTY)
  const [showNew, setShowNew] = useState(false)
  const [newForm, setNewForm] = useState<CaseInput>(EMPTY)

  function handleUpdate(id: string) {
    if (!filled(form)) return
    startTransition(async () => {
      const res = await runAdminAction('사례 수정', () => onUpdate(id, form))
      if (res.status !== 'ok') return
      setItems((prev) => prev.map((c) => (c.id === id
        ? { ...c, org_name: form.org_name.trim(), title: form.title.trim(), body: form.body.trim(), result: form.result.trim() || null }
        : c)))
      setEditingId(null)
    })
  }

  function handleCreate() {
    if (!filled(newForm)) return
    startTransition(async () => {
      const res = await runAdminAction('사례 추가', () => onCreate(newForm))
      if (res.status !== 'ok') return
      const created = res.created
      if (created) setItems((prev) => [...prev, created])
      setNewForm(EMPTY)
      setShowNew(false)
    })
  }

  async function handleDelete(c: CaseRow) {
    if (!(await confirm({ title: '이 사례를 지울까요?', rows: [{ label: '기관', value: c.org_name }, { label: '업무', value: c.title }], body: '기관 도입 화면에서 바로 사라지며 되돌릴 수 없습니다.', action: '사례 삭제', danger: true }))) return
    startTransition(async () => {
      const res = await runAdminAction('사례 삭제', () => onDelete(c.id))
      if (res.status === 'ok') setItems((prev) => prev.filter((x) => x.id !== c.id))
    })
  }

  function handleToggle(c: CaseRow) {
    if (isPending) return
    const next = !c.is_visible
    startTransition(async () => {
      const res = await runAdminAction('보임/숨김 변경', () => onToggle(c.id, next))
      if (res.status === 'ok') setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, is_visible: next } : x)))
    })
  }

  return (
    <div className="space-y-3">
      {isPending && <p className="text-xs text-mark">저장 중…</p>}
      {items.length === 0 && !showNew && (
        <p className="text-sm text-ink-faint">아직 넣은 사례가 없습니다. 지금은 기관 도입 화면에 업무별 쓰임새 예시만 나옵니다.</p>
      )}

      {items.map((c) =>
        editingId === c.id ? (
          <div key={c.id} className="border border-rule bg-paper-raised rounded-card p-4 space-y-3">
            <CaseFields value={form} onChange={setForm} />
            <div className="flex gap-2">
              <button onClick={() => handleUpdate(c.id)} disabled={isPending || !filled(form)} className="text-xs bg-mark text-white font-semibold px-3 py-1.5 rounded-lg hover:brightness-95 disabled:opacity-50">저장</button>
              <button onClick={() => setEditingId(null)} className="flex items-center gap-1.5 text-xs text-ink-soft border border-rule px-3 py-1.5 rounded-lg hover:text-ink"><X size={12} /> 취소</button>
            </div>
          </div>
        ) : (
          <div key={c.id} className="border border-rule bg-paper-raised rounded-card p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-sm font-medium break-keep ${c.is_visible ? 'text-ink' : 'text-ink-faint'}`}>{c.org_name} · {c.title}</p>
              <p className="text-xs text-ink-faint mt-1 line-clamp-1">{c.body}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => handleToggle(c)}
                disabled={isPending}
                title={c.is_visible ? '누르면 숨김' : '누르면 보임'}
                className={`text-[10px] font-semibold px-2 py-1 rounded-full border disabled:opacity-50 ${c.is_visible ? 'text-ok bg-ok-soft border-ok/20' : 'text-ink-soft bg-paper-shade border-rule'}`}
              >
                {c.is_visible ? '보임' : '숨김'}
              </button>
              <button onClick={() => { setEditingId(c.id); setForm({ org_name: c.org_name, title: c.title, body: c.body, result: c.result ?? '' }); setShowNew(false) }} title="수정" aria-label={`${c.title} 사례 수정`} className="p-1.5 text-ink-faint hover:text-ink rounded-lg hover:bg-paper-shade"><Pencil size={13} /></button>
              <button onClick={() => handleDelete(c)} title="삭제" aria-label={`${c.title} 사례 삭제`} className="p-1.5 text-ink-faint hover:text-danger rounded-lg hover:bg-danger-soft"><Trash2 size={13} /></button>
            </div>
          </div>
        ),
      )}

      {showNew ? (
        <div className="border border-mark/30 bg-mark/5 rounded-xl p-4 space-y-3">
          <CaseFields value={newForm} onChange={setNewForm} />
          <div className="flex gap-2">
            <button onClick={handleCreate} disabled={isPending || !filled(newForm)} className="text-xs bg-mark text-white font-semibold px-3 py-1.5 rounded-lg hover:brightness-95 disabled:opacity-50">사례 추가</button>
            <button onClick={() => { setShowNew(false); setNewForm(EMPTY) }} className="flex items-center gap-1.5 text-xs text-ink-soft border border-rule px-3 py-1.5 rounded-lg hover:text-ink"><X size={12} /> 취소</button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => { setShowNew(true); setEditingId(null) }}
          className="w-full flex items-center justify-center gap-2 py-3 border border-dashed border-rule rounded-xl text-sm text-ink-faint hover:text-ink-soft hover:border-mark/40"
        >
          <Plus size={15} /> 사례 추가
        </button>
      )}
    </div>
  )
}
