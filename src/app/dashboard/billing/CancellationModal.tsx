'use client'

/**
 * @컴포넌트: CancellationModal (+ 취소 사유·에러 매핑 유틸)
 * @설명: 구독 취소 이탈 사유 설문 모달. 통합 결제 표(BillingTable)에서 사용한다.
 *        상태·fetch는 부모가 관리하고, 이 파일은 표시(모달)와 사유 상수·에러 메시지 매핑만 담당한다.
 *        맨 위에 「○월 ○일이 지나면 이 키로 ○○를 쓸 수 없습니다」(굵게)와 기술 문제면 고객지원에 먼저
 *        알려 달라는 한 줄 + [문의하기]를 둔다 — 2026-12-14 수정계획 4-13, 문장은 대표님 확정.
 *        (앱은 만료되면 라이선스 인증 화면이 나온다 — 대표님 확인)
 */

import Link from 'next/link'
import { X, Loader2 } from 'lucide-react'

// ─── 취소 사유 옵션 ───────────────────────────────────────────────────────────

export const CANCEL_REASONS = [
  '가격이 너무 비쌉니다.',
  '필요한 기능이 부족합니다.',
  '사용하기가 너무 어렵습니다.',
  '단기 프로젝트에만 필요했습니다.',
  '더 나은 대안을 찾았습니다.',
  '기타 / 답변하지 않음.',
] as const

export type CancelReason = typeof CANCEL_REASONS[number]
export const OTHER_REASON: CancelReason = '기타 / 답변하지 않음.'

/** 취소 대상 구독(표시용 최소 정보) */
export interface CancelTarget {
  id: string
  productName: string
  currentPeriodEnd: string | null
}

/**
 * @함수명: cancelErrorMessage
 * @설명: 서버가 반환한 실패 code를 사용자용 한국어 메시지로 매핑한다(사유별 구분).
 */
export function cancelErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'ALREADY_CANCELLED':
      return '이미 취소 예약된 구독입니다. 페이지를 새로고침해 주세요.'
    case 'NOT_ACTIVE':
      return '이미 종료되었거나 취소할 수 없는 구독입니다.'
    case 'NOT_FOUND':
      return '구독 정보를 찾을 수 없습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.'
    case 'LS_API_ERROR':
      return '결제사에서 구독을 취소하지 못했습니다. 잠시 후 다시 시도하거나 고객센터로 문의해 주세요.'
    default:
      return '구독 취소에 실패했습니다. 다시 시도하거나 고객센터에 문의해 주세요.'
  }
}

interface ModalProps {
  target: CancelTarget
  selectedReason: CancelReason | ''
  onSelectReason: (r: CancelReason) => void
  otherText: string
  onOtherText: (t: string) => void
  cancelling: boolean
  onKeep: () => void
  onConfirm: () => void
}

export default function CancellationModal({
  target, selectedReason, onSelectReason, otherText, onOtherText,
  cancelling, onKeep, onConfirm,
}: ModalProps) {
  const fmtDate = target.currentPeriodEnd
    ? new Date(target.currentPeriodEnd).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', year: 'numeric' })
    : null

  const canSubmit = !!selectedReason && !cancelling
  // 제품 짧은 이름 — 「지니워크 : 공무원 AI 업무」 → 「지니워크」
  const shortName = target.productName.split(':')[0].trim() || target.productName

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={onKeep} />

      {/* 안내 두 줄이 늘어 낮은 휴대폰 화면보다 길어질 수 있다 — 창 안에서 스크롤되게(버튼이 화면 밖으로 잘리지 않게) */}
      <div className="relative z-10 w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto bg-paper-raised border border-rule rounded-2xl shadow-2xl p-6">
        <button onClick={onKeep} title="닫기" aria-label="닫기" className="absolute top-4 right-4 text-ink-faint hover:text-ink transition-colors" disabled={cancelling}>
          <X size={16} />
        </button>

        <div className="mb-5">
          <h2 className="text-lg font-bold text-ink">떠나신다니 아쉽습니다.</h2>
          {/* 잃는 것 — 근거: 취소는 자동 갱신 중단이고 라이선스는 결제 기간 끝(subscription_expired)에 만료(CLAUDE.md §4) */}
          {fmtDate && (
            <div className="mt-3 bg-paper border border-rule rounded-lg px-3 py-2.5">
              <p className="text-sm font-bold text-ink">{fmtDate}이 지나면 이 키로 {shortName}를 쓸 수 없습니다.</p>
              <p className="text-xs text-ink-faint mt-1">그날까지는 지금처럼 쓰실 수 있고, 다음 결제는 되지 않습니다.</p>
            </div>
          )}
          {/* 기술 문제로 떠나는 분은 해지 전에 붙잡는다 — 늘 보인다 */}
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs text-ink-soft leading-relaxed">
              설치·인증·오류 때문이라면 해지하기 전에 고객지원에 먼저 알려 주세요.
            </p>
            <Link
              href="/dashboard/support"
              className="shrink-0 inline-flex items-center min-h-9 px-3 rounded-lg border border-rule text-xs font-medium text-ink hover:border-mark/40 hover:text-mark transition-colors"
            >
              문의하기
            </Link>
          </div>
          <p className="text-sm text-ink-soft mt-4">취소하시는 이유를 알려주시겠어요?</p>
        </div>

        <div className="flex flex-col gap-2 mb-6">
          {CANCEL_REASONS.map((reason) => (
            <label
              key={reason}
              className={`flex items-start gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-colors ${
                selectedReason === reason ? 'border-mark/40 bg-mark/5' : 'border-rule hover:border-mark/40'
              }`}
            >
              <input
                type="radio"
                name="cancel-reason"
                value={reason}
                checked={selectedReason === reason}
                onChange={() => onSelectReason(reason)}
                className="mt-0.5 accent-mark shrink-0"
              />
              <span className="text-sm text-ink-soft leading-snug">{reason}</span>
            </label>
          ))}

          {selectedReason === OTHER_REASON && (
            <textarea
              value={otherText}
              onChange={(e) => onOtherText(e.target.value)}
              placeholder="(선택) 자세한 내용을 알려주세요"
              rows={3}
              className="w-full mt-1 bg-paper border border-rule rounded-xl px-4 py-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark transition-colors resize-none"
            />
          )}
        </div>

        <div className="flex flex-col gap-2">
          <button
            onClick={onKeep}
            disabled={cancelling}
            className="w-full py-2.5 rounded-xl text-sm font-semibold bg-mark text-white hover:brightness-95 transition-colors disabled:opacity-50"
          >
            구독 유지하기
          </button>
          <button
            onClick={onConfirm}
            disabled={!canSubmit}
            className="w-full py-2.5 rounded-xl text-sm font-medium border border-danger/30 text-danger hover:border-danger/60 hover:text-danger hover:bg-danger-soft transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {cancelling && <Loader2 size={14} className="animate-spin" />}
            구독 취소하기
          </button>
        </div>
      </div>
    </div>
  )
}
