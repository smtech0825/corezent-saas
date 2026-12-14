'use client'

/**
 * @컴포넌트: PcChangeStrip
 * @설명: 내 라이선스의 사용 중 지니워크 키 아래 한 줄 — 인증된 PC·남은 횟수·[PC 변경](2026-12-14 수정계획 4-3).
 *        누르면 확인 창을 한 번 띄우고, 해제되면 같은 자리에 다음 할 일을 한 줄로 알린다.
 *        막힌 경우(기간 제한·남은 횟수 0)는 이유를 같은 줄에 쓰고, 0번이면 버튼 대신 고객지원으로 잇는다.
 */

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Monitor } from 'lucide-react'
import { changeMyPc } from './actions'
import type { PcStatus } from './_lib/pc-status'

interface Props {
  licenseId: string
  /** 키 앞 8자(확인 창 표시용) */
  keyHead: string
  status: PcStatus
}

/** 한국 날짜(예: 2026년 12월 1일) */
const kstDay = (iso: string) =>
  new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso))

const BTN = 'inline-flex items-center justify-center gap-1.5 min-h-9 px-3.5 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap'

export default function PcChangeStrip({ licenseId, keyHead, status: s }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  /** 해제를 요청한다 — 끝나면 창을 닫고 목록을 다시 읽는다 */
  function confirm() {
    startTransition(async () => {
      try {
        const r = await changeMyPc(licenseId)
        if (r.ok) { setDone(true); setError('') } else setError(r.message)
      } catch {
        setError('연결이 끊겼습니다. 다시 눌러 주세요.')
      }
      setOpen(false)
      router.refresh()
    })
  }

  const blocked = s.nextAt !== null
  const left = <span className="text-sm text-ink-soft">PC 변경 남은 횟수 <b className="text-ink">{s.left}번</b></span>

  let info: React.ReactNode
  let action: React.ReactNode = null
  if (done) {
    info = (
      <span className="flex items-start gap-2 text-sm text-ok">
        <Check size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        PC를 해제했습니다. 새 PC에서 지니워크를 열고 키를 넣어 [인증하기]를 누르세요.
      </span>
    )
    action = left
  } else {
    info = (
      <span className="flex items-center gap-2 text-sm text-ink-soft">
        <Monitor size={15} className="shrink-0" aria-hidden="true" />
        {s.pcs === 0
          ? <span>인증된 PC 없음 · 새 PC에서 키를 넣어 인증하세요</span>
          : <span>인증된 PC <b className="text-ink">{s.pcs}대</b> / {s.limit}대{s.lastAt ? ` · ${kstDay(s.lastAt)} 인증` : ''}</span>}
      </span>
    )
    if (s.pcs > 0 && s.left <= 0) {
      action = (
        <>
          <span className="text-sm text-ink-soft">PC 변경 남은 횟수 <b className="text-ink">0번</b> · 더 바꾸시려면 문의해 주세요</span>
          <Link href="/dashboard/support" className={`${BTN} border-pen text-pen hover:bg-pen/5`}>고객지원 문의</Link>
        </>
      )
    } else if (s.pcs > 0 && blocked) {
      action = (
        <>
          <span className="text-sm text-caution">{s.periodDays}일에 {s.periodMax}번까지입니다. {kstDay(s.nextAt as string)}부터 다시 할 수 있습니다.</span>
          <button type="button" disabled className={`${BTN} border-rule text-ink-faint bg-paper-shade cursor-not-allowed`}>PC 변경</button>
        </>
      )
    } else if (s.pcs > 0) {
      action = (
        <>
          {left}
          <button type="button" onClick={() => { setError(''); setOpen(true) }} className={`${BTN} border-pen text-pen bg-paper-raised hover:bg-pen/5`}>
            PC 변경
          </button>
        </>
      )
    } else {
      action = left // 인증된 PC 없음 — 해제할 것이 없으니 버튼 없이 횟수만
    }
  }

  return (
    <div className="mx-5 mb-4 rounded-lg border border-rule bg-paper-shade/60 px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {info}
        <div className="flex flex-wrap items-center gap-3">{action}</div>
      </div>
      {error && <p className="mt-2 text-sm text-danger break-keep" role="alert">{error}</p>}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={() => !pending && setOpen(false)} />
          <div role="dialog" aria-modal="true" aria-labelledby={`pc-change-title-${licenseId}`}
            className="relative bg-paper-raised border border-rule rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <h3 id={`pc-change-title-${licenseId}`} className="text-lg font-bold text-ink mb-3">PC 변경을 할까요?</h3>
            <p className="text-sm text-ink-soft leading-relaxed mb-3 break-keep">
              이 키에 인증된 PC {s.pcs}대를 해제합니다. 해제한 뒤 새 PC에서 지니워크를 열고 키를 넣어{' '}
              <b className="text-ink">[인증하기]</b>를 누르세요.
            </p>
            <dl className="text-sm bg-paper-shade border border-rule rounded-xl px-4 py-3 mb-3 space-y-1">
              <div className="flex gap-3"><dt className="w-[72px] shrink-0 text-ink-faint">키</dt><dd className="text-ink font-mono">{keyHead}…</dd></div>
              <div className="flex gap-3"><dt className="w-[72px] shrink-0 text-ink-faint">남은 횟수</dt><dd className="text-ink">{s.left}번 → 새 PC에서 인증하면 {s.left - 1}번</dd></div>
              <div className="flex gap-3"><dt className="w-[72px] shrink-0 text-ink-faint">횟수 제한</dt><dd className="text-ink">{s.periodDays}일에 {s.periodMax}번까지</dd></div>
            </dl>
            <p className="text-xs text-ink-faint leading-relaxed mb-5">쓰던 PC로 다시 돌아가는 것은 횟수를 쓰지 않습니다.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} disabled={pending}
                className="px-4 py-2 text-sm font-semibold text-ink border-2 border-ink rounded-xl hover:bg-paper-shade transition-colors disabled:opacity-50">
                그만두기
              </button>
              <button type="button" onClick={confirm} disabled={pending}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-pen hover:brightness-95 rounded-xl transition-colors disabled:opacity-60">
                {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                PC 변경
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
