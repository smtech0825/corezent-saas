'use client'

/**
 * @컴포넌트: BillingToggle
 * @설명: 월간/연간 결제 전환 — 둥근 버튼 두 개. 홈 요금 부분과 /pricing이 같은 모양을 쓴다.
 *        2026-12-10 대표님 승인 시안 3 A안(design-concepts/design-refine-5.html).
 *        예전엔 홈은 밀어서 켜는 스위치, /pricing은 둥근 버튼이라 같은 기능이 두 모양이었다.
 *        제품 화면 구매 바의 기간 선택(SegmentControl)은 옆 옵션들과 한 묶음이라 이 부품을 쓰지 않는다.
 */

interface Props {
  /** 연간 선택 여부 */
  annual: boolean
  /** 선택 변경 — 누른 쪽이 연간이면 true */
  onChange: (annual: boolean) => void
  /** 연간 할인율(%) — 0 이하면 「N% 절약」 표시를 숨긴다 */
  savePct: number
}

/**
 * @함수명: BillingToggle
 * @설명: 월간·연간 버튼을 그리고, 누르면 onChange로 연간 여부를 알립니다.
 * @매개변수: annual - 연간 선택 여부, onChange - 변경 콜백, savePct - 연간 할인율
 * @반환값: 전환 버튼 묶음
 */
export default function BillingToggle({ annual, onChange, savePct }: Props) {
  const btn = 'whitespace-nowrap px-5 py-2 rounded-full text-sm font-medium transition-colors duration-200'
  return (
    <div
      role="radiogroup"
      aria-label="결제 주기"
      className="inline-flex items-center border border-rule bg-paper-raised rounded-full p-1.5 gap-0.5"
    >
      <button
        type="button"
        role="radio"
        aria-checked={!annual}
        onClick={() => onChange(false)}
        className={`${btn} ${!annual ? 'bg-pen text-white' : 'text-ink-soft hover:text-ink'}`}
      >
        월간
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={annual}
        onClick={() => onChange(true)}
        className={`${btn} inline-flex items-center gap-2 ${annual ? 'bg-pen text-white' : 'text-ink-soft hover:text-ink'}`}
      >
        연간
        {savePct > 0 && (
          <span
            className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full transition-colors duration-200 ${
              annual ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {savePct}% 절약
          </span>
        )}
      </button>
    </div>
  )
}
