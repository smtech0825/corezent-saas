'use client'

/**
 * @파일: admin/support/[id]/CannedReplies.tsx
 * @설명: 「자주 쓰는 답변」 단추 줄과 고치기 상자(2026-12-14 수정계획 5-7).
 *        단추는 입력칸에 글을 넣기만 한다 — 보내기는 언제나 「답변 보내기」로만.
 *        저장은 사이트 설정 저장 API(/api/admin/settings)를 그대로 쓴다(관리자 확인·작업 기록 포함).
 */

import { useState } from 'react'
import { CANNED_KEY, type CannedReply } from '@/lib/support-canned'

/**
 * @컴포넌트: CannedPicker
 * @설명: 답변 칸 위 단추 줄. 답변이 하나도 없으면 그리지 않는다.
 */
export function CannedPicker({ replies, onPick, disabled }: {
  replies: CannedReply[]
  onPick: (body: string) => void
  disabled?: boolean
}) {
  if (replies.length === 0) return null
  return (
    <div>
      <p className="text-xs text-ink-faint mb-1.5">자주 쓰는 답변: 누르면 아래 입력칸에 들어갑니다. 바로 보내지는 않습니다.</p>
      <div className="flex flex-wrap gap-1.5">
        {replies.map((r, i) => (
          <button
            key={`${i}-${r.label}`}
            type="button"
            disabled={disabled}
            onClick={() => onPick(r.body)}
            className="text-xs border border-rule rounded-full px-3 py-1 text-ink-soft bg-paper hover:border-pen/40 hover:text-ink transition-colors disabled:opacity-50"
          >
            {r.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * @컴포넌트: CannedEditor
 * @설명: 답변 칸 아래 접기 상자 — 자주 쓰는 답변 전체를 글 하나로 고쳐 저장한다.
 * @매개변수: saved - 지금 저장된 글 / onSaved - 저장 성공 시 새 글을 알려 단추 줄을 바로 바꾼다
 */
export function CannedEditor({ saved, onSaved }: { saved: string; onSaved: (text: string) => void }) {
  const [draft, setDraft] = useState(saved)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const dirty = draft !== saved

  /** 설정 저장 API로 한 키만 보낸다 — 다른 설정 값은 건드리지 않는다 */
  async function save() {
    setState('saving')
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [CANNED_KEY]: draft }),
      })
      if (!res.ok) throw new Error(String(res.status))
      onSaved(draft)
      setState('saved')
    } catch (err) {
      console.error('[CannedEditor] 저장 실패:', err)
      setState('error')
    }
  }

  return (
    <details>
      <summary className="text-xs text-ink-soft cursor-pointer select-none hover:text-ink">자주 쓰는 답변 고치기</summary>
      <div className="mt-3 space-y-2">
        <p className="text-xs text-ink-soft leading-relaxed">
          답변 사이는 <b className="text-ink">---</b> 한 줄로 나눕니다. 각 답변의 <b className="text-ink">첫 줄은 이름</b>(위 단추에 보임),
          둘째 줄부터가 입력칸에 들어갈 글입니다.
        </p>
        <textarea
          aria-label="자주 쓰는 답변 전체"
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setState('idle') }}
          rows={14}
          className="w-full bg-paper border border-rule rounded-xl px-4 py-3 text-sm text-ink leading-relaxed focus:outline-none focus:border-mark resize-y"
        />
        <div className="flex items-center justify-end gap-3">
          {state === 'error' && <span role="status" className="text-xs text-danger">저장하지 못했습니다. 다시 눌러 주세요.</span>}
          {state === 'saved' && !dirty && <span role="status" className="text-xs text-ok">저장했습니다</span>}
          <button
            type="button"
            onClick={save}
            disabled={state === 'saving' || !dirty}
            className="bg-mark text-white font-semibold text-sm px-4 py-2 rounded-lg hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {state === 'saving' ? '저장 중…' : '자주 쓰는 답변 저장'}
          </button>
        </div>
      </div>
    </details>
  )
}
