'use client'

/**
 * @컴포넌트: BulkScope
 * @설명: 목록 체크박스로 여러 건을 한 번에 처리하는 공용 틀(수정계획 5-14 — 회원 문의 닫기·비회원 문의 답변함).
 *        체크박스는 서버 화면이 그린다: 줄마다 data-bulk-id, 「모두 선택」은 data-bulk-all.
 *        이 틀은 그 체크 상태만 읽어 위에 「N건 선택함 · [버튼] · 선택 해제」 줄을 띄운다.
 *        체크한 것이 없으면 줄도 없다 — 체크칸이 없는 목록은 예전 화면 그대로.
 *        되돌릴 수 있는 작업만 넣는다(일괄 탈퇴·회수·역할 변경·입금 확인·환불 금지, 계획서 5-14).
 */

import { useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

/** 되돌리기에 쓰는 「무엇을 어떤 상태로」 한 건 */
export interface BulkRestore { id: string; from: string }

/** 일괄 처리 결과 — error가 있으면 아무것도 바뀌지 않았다는 뜻 */
export interface BulkResult { error: string | null; count: number; restore?: BulkRestore[] }

interface Props {
  children: ReactNode
  buttonLabel: string
  /** 완료 문구 뒷부분 — 「2건을 {doneText}.」 */
  doneText: string
  note: string
  run: (ids: string[]) => Promise<BulkResult>
  undo?: (restore: BulkRestore[]) => Promise<string | null>
}

const LOST = '연결이 끊겼습니다. 다시 눌러 주세요.'

export default function BulkScope({ children, buttonLabel, doneText, note, run, undo }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [count, setCount] = useState(0)
  const [done, setDone] = useState<{ text: string; restore?: BulkRestore[] } | null>(null)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  /** 이 틀 안의 줄 체크박스 전부 */
  const boxes = () => [...(ref.current?.querySelectorAll<HTMLInputElement>('input[data-bulk-id]') ?? [])]

  /** 선택 수를 다시 세고 「모두 선택」 칸을 맞춘다 */
  function sync() {
    const all = boxes()
    const n = all.filter((b) => b.checked).length
    const head = ref.current?.querySelector<HTMLInputElement>('input[data-bulk-all]')
    if (head) {
      head.checked = n > 0 && n === all.length
      head.indeterminate = n > 0 && n < all.length
    }
    setCount(n)
  }

  /** 체크박스가 바뀔 때(이벤트가 위로 올라온다) */
  function onChange(e: FormEvent<HTMLDivElement>) {
    const t = e.target
    if (!(t instanceof HTMLInputElement)) return
    if (t.dataset.bulkAll !== undefined) boxes().forEach((b) => { b.checked = t.checked })
    else if (t.dataset.bulkId === undefined) return
    setDone(null)
    setError('')
    sync()
  }

  /** 체크를 모두 푼다 */
  function clear() {
    boxes().forEach((b) => { b.checked = false })
    sync()
  }

  /** 선택한 건을 처리한다 */
  function apply() {
    const ids = boxes().filter((b) => b.checked).map((b) => b.dataset.bulkId ?? '').filter(Boolean)
    startTransition(async () => {
      const r = await run(ids).catch((): BulkResult => ({ error: LOST, count: 0 }))
      if (r.error) { setError(r.error); return }
      clear()
      setDone({ text: `${r.count}건을 ${doneText}.`, restore: r.restore })
      router.refresh()
    })
  }

  /** 방금 처리한 것을 처리 전 상태로 돌린다 */
  function revert() {
    const restore = done?.restore
    if (!undo || !restore?.length) return
    startTransition(async () => {
      const msg = await undo(restore).catch(() => LOST)
      if (msg) { setError(msg); return }
      setDone({ text: '되돌렸습니다.' })
      router.refresh()
    })
  }

  const showDone = Boolean(done) && count === 0

  return (
    <div ref={ref} onChange={onChange} className="space-y-3">
      {(count > 0 || done || error) && (
        <div role="status"
          className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border px-4 py-2.5 text-sm ${
            showDone && !error ? 'border-ok/40 bg-ok-soft' : 'border-rule bg-paper-raised'}`}>
          {count > 0 ? (
            <>
              <span className="font-semibold text-ink">{count}건 선택함</span>
              <button type="button" onClick={apply} disabled={pending}
                className="inline-flex items-center gap-1.5 text-white bg-mark hover:brightness-95 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60">
                {pending && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
                {buttonLabel}
              </button>
              <button type="button" onClick={clear} disabled={pending}
                className="text-ink-soft text-xs underline underline-offset-2 hover:text-ink">
                선택 해제
              </button>
              <span className="text-xs text-ink-faint sm:ml-auto">{note}</span>
            </>
          ) : done ? (
            <>
              <span className="font-semibold text-ok">{done.text}</span>
              {undo && done.restore?.length ? (
                <button type="button" onClick={revert} disabled={pending}
                  className="text-ink-soft text-xs underline underline-offset-2 hover:text-ink disabled:opacity-50">
                  되돌리기
                </button>
              ) : null}
            </>
          ) : null}
          {error && <span className="text-xs text-danger" role="alert">{error}</span>}
        </div>
      )}
      {children}
    </div>
  )
}
