/**
 * @파일: app/trial/SurveyParts.tsx
 * @설명: 체험 설문의 고르기 묶음(하나 고르기·여러 개 고르기)과 개인정보 동의 안내.
 */

import type { ReactNode } from 'react'

interface ChoiceProps {
  id: string
  legend: string
  type: 'radio' | 'checkbox'
  options: readonly string[]
  selected: readonly string[]
  onPick: (option: string) => void
  error?: string
  children?: ReactNode
}

/** 고르기 묶음. 휴대폰에서도 누르기 쉽게 한 줄 전체가 눌린다 */
export function ChoiceGroup({ id, legend, type, options, selected, onPick, error, children }: ChoiceProps) {
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={error ? `${id}-error` : undefined} className="min-w-0 focus:outline-none">
      <legend className="mb-1.5 text-sm font-semibold text-ink">{legend}<span className="ml-1 text-seal">*</span></legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md border border-rule bg-paper-raised px-3.5 py-2 text-sm text-ink break-keep has-checked:border-pen has-checked:bg-pen/5">
            <input type={type} name={id} checked={selected.includes(o)} onChange={() => onPick(o)} className="size-4 shrink-0 accent-pen" />
            {o}
          </label>
        ))}
      </div>
      {children}
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-seal">{error}</p>}
    </fieldset>
  )
}

/** 「개인정보 보호법」 제15조제2항이 알리라고 정한 네 가지 */
export function PrivacyNotice() {
  return (
    <dl className="space-y-2 rounded-md border border-rule bg-paper p-4 text-sm leading-relaxed text-ink-soft break-keep">
      <div><dt className="font-semibold text-ink">수집·이용 목적</dt><dd>무료 체험 신청 처리와 안내, 같은 사람이 여러 번 신청하는 것 막기, 제품 개선</dd></div>
      <div><dt className="font-semibold text-ink">수집 항목</dt><dd>성함, 이메일, 소속 기관명, 소속 유형, 부서명, 휴대폰 번호, 설문 답</dd></div>
      <div><dt className="font-semibold text-ink">보유·이용 기간</dt><dd>신청한 날부터 1년. 휴대폰 번호는 원래 번호를 저장하지 않고, 되돌릴 수 없는 대조값만 저장합니다.</dd></div>
      <div><dt className="font-semibold text-ink">거부할 권리와 불이익</dt><dd>동의하지 않을 수 있습니다. 그때는 무료 체험을 신청할 수 없습니다.</dd></div>
    </dl>
  )
}
