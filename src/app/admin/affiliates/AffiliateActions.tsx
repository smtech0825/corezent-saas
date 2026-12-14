'use client'

/**
 * @컴포넌트: AffiliateActions
 * @설명: 제휴 관리 인터랙션 버튼 모음 — 관리자 전용.
 *        ConvertButton(커미션→크레딧 전환), IssueDiscountForm(크레딧→LS 할인 발급),
 *        ResolveButton(검토 플래그 해제). 결과 메시지를 인라인 표시.
 */

import { useState, useTransition } from 'react'
import { Loader2, ArrowRightLeft, Ticket, Check } from 'lucide-react'
import { formatMoney, toMinorUnits, currencyUnitLabel } from '@/lib/money'
import {
  convertCommissionsAction,
  issueCreditDiscountAction,
  resolveReviewAction,
} from './actions'
import { useConfirm } from '@/components/admin/ConfirmDialog'

/** 추천인 전환 가능 커미션을 크레딧으로 전환 */
export function ConvertButton({ referrerId }: { referrerId: string }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const confirm = useConfirm()

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={async () => {
          // 커미션이 크레딧으로 옮겨가면 사람 손 없이는 되돌릴 수 없다 → 실행 전 재확인.
          if (!(await confirm({
            title: '커미션을 스토어 크레딧으로 전환할까요?',
            body: '이 제휴자의 전환 가능한 커미션이 스토어 크레딧으로 옮겨집니다. 원래대로 되돌릴 수 없습니다.',
            action: '크레딧으로 전환',
            danger: true,
          }))) return
          start(async () => {
            try { const r = await convertCommissionsAction(referrerId); setMsg({ ok: r.ok, text: r.message }) }
            catch { setMsg({ ok: false, text: '처리 실패 (030 적용·권한 확인)' }) }
          })
        }}
        disabled={pending}
        className="inline-flex items-center gap-1.5 bg-mark/10 border border-mark/30 text-mark hover:bg-mark/20 disabled:opacity-60 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
      >
        {pending ? <Loader2 size={12} className="animate-spin" /> : <ArrowRightLeft size={12} />}
        전환
      </button>
      {msg && <span className={`text-[11px] ${msg.ok ? 'text-ok' : 'text-danger'} text-right whitespace-nowrap`}>{msg.text}</span>}
    </div>
  )
}

/** 사용자 크레딧을 1회용 LS 할인으로 발급(차감 포함) */
export function IssueDiscountForm({ userId, currency }: { userId: string; currency: string }) {
  const [amount, setAmount] = useState('')
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const confirm = useConfirm()

  async function submit() {
    // 입력은 통화의 기본 단위(원) → 저장은 최소단위 정수. 환산 규칙은 lib/money 한 곳에만 있다.
    const cents = toMinorUnits(parseFloat(amount || '0'), currency)
    if (!Number.isInteger(cents) || cents <= 0) {
      setMsg({ ok: false, text: '금액을 입력하세요.' })
      return
    }
    // 크레딧 차감 + 할인코드 발급은 되돌릴 수 없다 → 금액을 다시 보여주고 확인받는다.
    if (!(await confirm({
      title: '할인코드를 발급할까요?',
      rows: [{ label: '금액', value: formatMoney(cents, currency) }],
      body: '같은 금액이 이 회원의 스토어 크레딧에서 차감됩니다. 되돌릴 수 없습니다.',
      action: '할인코드 발급',
      danger: true,
    }))) return
    start(async () => {
      try {
        const r = await issueCreditDiscountAction(userId, cents)
        setMsg({ ok: r.ok, text: r.message })
        if (r.ok) setAmount('')
      } catch {
        setMsg({ ok: false, text: '처리 실패 (030 적용·권한 확인)' })
      }
    })
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          step="1"
          min="0"
          aria-label="발급할 할인 금액"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          className="w-24 bg-paper border border-rule text-ink text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-mark"
        />
        <span className="text-xs text-ink-faint">{currencyUnitLabel(currency)}</span>
        <button
          onClick={submit}
          disabled={pending}
          className="inline-flex items-center gap-1.5 bg-paper-shade hover:bg-paper-shade disabled:opacity-60 text-ink-soft hover:text-ink text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
        >
          {pending ? <Loader2 size={12} className="animate-spin" /> : <Ticket size={12} />}
          할인 발급
        </button>
      </div>
      {msg && <span className={`text-[11px] ${msg.ok ? 'text-ok' : 'text-danger'} text-right max-w-[260px]`}>{msg.text}</span>}
    </div>
  )
}

/** 검토 플래그 해제 */
export function ResolveButton({ commissionId }: { commissionId: string }) {
  const [pending, start] = useTransition()
  const [done, setDone] = useState(false)

  return (
    <button
      onClick={() => start(async () => {
        try { const r = await resolveReviewAction(commissionId); if (r.ok) setDone(true) }
        catch { /* 030 미적용/권한 오류 — 버튼 상태 유지 */ }
      })}
      disabled={pending || done}
      className="inline-flex items-center gap-1.5 bg-paper-shade hover:bg-paper-shade disabled:opacity-60 text-ink-soft hover:text-ink text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
    >
      {pending ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
      {done ? '해제됨' : '검토 완료'}
    </button>
  )
}
