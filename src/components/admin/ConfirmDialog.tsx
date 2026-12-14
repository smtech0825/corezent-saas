'use client'

/**
 * @컴포넌트: ConfirmProvider / useConfirm
 * @설명: 관리자 공용 확인창(2026-12-14 수정계획 5-8). 브라우저 기본 알림창과 화면마다 따로 만든 확인창을 대신한다.
 *        모양 : 질문 제목 → 대상 요약(행) → 결과 한두 줄·바뀌는 것 목록 → [그만두기] [결과를 적은 버튼].
 *        위험(되돌릴 수 없음)=빨강, 일반=파랑. 「환불」처럼 직접 입력을 받을 때만 typeWord.
 *        ★ 실수 방지 : Esc · 바깥 클릭 · 그만두기는 모두 false(아무것도 안 함). 열리면 그만두기에 초점 → 엔터를 잘못 눌러도 실행 안 됨.
 *        run을 주면 창 안에서 실행하고, 실패 문장을 돌려주면 창을 닫지 않고 그 문장을 보여 준다(닫히면 처리된 줄 안다).
 *        AdminShell이 ConfirmProvider로 감싸므로 관리자 화면 어디서나 `const confirm = useConfirm()`.
 */

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

export interface ConfirmOptions {
  /** 질문 — 예: 「이 키를 회수할까요?」 */
  title: string
  /** 대상 요약 — 무엇에 하는지(키·회원·금액 등) */
  rows?: Array<{ label: string; value: string; mono?: boolean }>
  /** 누르면 어떻게 되는지 한두 줄(\n 줄바꿈 유지) */
  body?: string
  /** 이번에 바뀌는 것 목록 — 여러 확인을 한 창에 모을 때 */
  list?: string[]
  /** 실행 버튼 이름 — 「확인」 대신 하는 일을 그대로 */
  action: string
  /** 되돌릴 수 없는 일이면 true(빨강) */
  danger?: boolean
  /** 이 낱말을 그대로 입력해야 실행 버튼이 켜진다(환불만) */
  typeWord?: string
  /** 창 안에서 실행 — 실패하면 화면에 보여 줄 문장, 성공하면 null */
  run?: () => Promise<string | null>
}

type Ask = (o: ConfirmOptions) => Promise<boolean>

const Ctx = createContext<Ask | null>(null)

/**
 * @함수명: useConfirm
 * @설명: 공용 확인창을 여는 함수를 돌려줍니다. 결과는 실행했으면 true, 그만두면 false.
 * @반환값: (옵션) => Promise<boolean>
 */
export function useConfirm(): Ask {
  const ask = useContext(Ctx)
  if (!ask) throw new Error('useConfirm은 ConfirmProvider(관리자 화면) 안에서만 쓸 수 있습니다.')
  return ask
}

/** 관리자 화면 전체를 감싸 확인창 하나를 공유한다 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ o: ConfirmOptions; n: number } | null>(null)
  const resolveRef = useRef<((v: boolean) => void) | null>(null)

  const ask = useCallback<Ask>((o) => new Promise<boolean>((resolve) => {
    resolveRef.current?.(false) // 이미 떠 있던 창은 「그만두기」로 닫는다
    resolveRef.current = resolve
    setOpen((prev) => ({ o, n: (prev?.n ?? 0) + 1 }))
  }), [])

  const finish = useCallback((v: boolean) => {
    resolveRef.current?.(v)
    resolveRef.current = null
    setOpen(null)
  }, [])

  return (
    <Ctx.Provider value={ask}>
      {children}
      {open && <Dialog key={open.n} o={open.o} finish={finish} />}
    </Ctx.Provider>
  )
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled])'

function Dialog({ o, finish }: { o: ConfirmOptions; finish: (v: boolean) => void }) {
  const id = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [typed, setTyped] = useState('')
  const [err, setErr] = useState('')

  const cancel = useCallback(() => { if (!busyRef.current) finish(false) }, [finish])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); cancel(); return }
      if (e.key !== 'Tab' || !boxRef.current) return
      // 창 밖으로 초점이 나가지 않게 처음↔끝을 잇는다
      const els = Array.from(boxRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (els.length === 0) return
      const first = els[0]
      const last = els[els.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
  }, [cancel])

  async function go() {
    if (busyRef.current) return
    if (o.run) {
      busyRef.current = true
      setBusy(true)
      setErr('')
      let fail: string | null
      try {
        fail = await o.run()
      } catch (e) {
        console.error('[ConfirmDialog] 실행 실패:', e)
        fail = '처리 요청을 보내지 못했습니다. 인터넷 연결과 로그인 상태를 확인한 뒤 다시 시도해 주세요.'
      }
      busyRef.current = false
      setBusy(false)
      if (fail) { setErr(fail); return }
    }
    finish(true)
  }

  const typedOk = !o.typeWord || typed.trim() === o.typeWord

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={cancel} aria-hidden />
      <div
        ref={boxRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-paper-raised border border-rule rounded-2xl shadow-2xl p-6"
      >
        <h3 id={`${id}-t`} className="text-lg font-bold text-ink break-keep">{o.title}</h3>

        {o.rows && o.rows.length > 0 && (
          <dl className="mt-4 bg-paper-shade border border-rule rounded-lg px-4 py-3 text-sm space-y-1.5">
            {o.rows.map((r) => (
              <div key={r.label} className="flex gap-3">
                <dt className="w-16 shrink-0 text-ink-faint">{r.label}</dt>
                <dd className={`text-ink break-all ${r.mono ? 'font-mono' : ''}`}>{r.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div id={`${id}-d`}>
          {o.body && <p className="mt-4 text-sm text-ink-soft leading-relaxed break-keep whitespace-pre-line">{o.body}</p>}
          {o.list && o.list.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm text-ink list-disc pl-5 break-keep">
              {o.list.map((t) => <li key={t}>{t}</li>)}
            </ul>
          )}
        </div>

        {o.typeWord && (
          <>
            <p className="mt-3 text-sm text-ink-soft">계속하려면 아래에 <b className="text-ink">{o.typeWord}</b>을(를) 입력하세요.</p>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={o.typeWord}
              aria-label={`확인 낱말 ‘${o.typeWord}’ 입력`}
              disabled={busy}
              className="mt-2 w-full bg-paper border border-rule rounded-lg px-4 py-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-danger/60"
            />
          </>
        )}

        {err && <p role="alert" className="mt-3 text-sm text-danger break-keep">{err}</p>}

        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancel}
            disabled={busy}
            className="px-4 py-2.5 rounded-lg border-2 border-ink text-sm font-medium text-ink hover:bg-paper-shade disabled:opacity-50"
          >
            그만두기
          </button>
          <button
            type="button"
            onClick={go}
            disabled={busy || !typedOk}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed ${o.danger ? 'bg-danger' : 'bg-pen'}`}
          >
            {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
            {o.action}
          </button>
        </div>
      </div>
    </div>
  )
}
