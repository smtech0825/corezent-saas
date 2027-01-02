/**
 * @파일: app/trial/SurveyParts.tsx
 * @설명: 체험 설문의 고르기 묶음(하나 고르기·여러 개 고르기)과 개인정보 동의 안내.
 */

import type { ReactNode } from 'react'
import { TRIAL_EMAIL_KEEP } from '@/lib/trial'

interface ChoiceProps {
  id: string
  legend: string
  type: 'radio' | 'checkbox'
  options: readonly string[]
  selected: readonly string[]
  onPick: (option: string) => void
  error?: string
  /** 제목 아래 설명 */
  hint?: string
  /** 선택 문항이면 별표 대신 (선택)을 붙인다 */
  optional?: boolean
  children?: ReactNode
}

/** 고르기 묶음. 휴대폰에서도 누르기 쉽게 한 줄 전체가 눌린다 */
export function ChoiceGroup({ id, legend, type, options, selected, onPick, error, hint, optional, children }: ChoiceProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={describedBy || undefined} className="min-w-0 focus:outline-none">
      <legend className="mb-1.5 text-sm font-semibold text-ink">{legend}{optional ? ' (선택)' : <span className="ml-1 text-seal">*</span>}</legend>
      {hint && <p id={`${id}-hint`} className="mb-2 text-xs text-ink-faint break-keep">{hint}</p>}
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

/** 동의마다 「개인정보 보호법」 제15조제2항이 알리라고 정한 네 가지 */
const NOTICES = {
  required: [
    ['수집·이용 목적', '무료 체험 신청 처리와 안내, 체험 대상(공공기관 종사자) 확인, 같은 사람이 여러 번 신청하는 것 막기'],
    ['수집 항목', '성함, 이메일, 소속 기관명, 소속 유형, PC 환경, 피드백 조건 동의 여부'],
    ['보유·이용 기간', `신청한 날부터 1년(탈퇴하면 바로 삭제). 체험 키의 이메일은 ${TRIAL_EMAIL_KEEP}`],
    ['거부할 권리와 불이익', '동의하지 않을 수 있습니다. 그때는 무료 체험을 신청할 수 없습니다.'],
  ],
  optional: [
    ['수집·이용 목적', '제품 개선과 사용 안내'],
    ['수집 항목', '부서명, 주로 만드는 문서, 시간이 오래 걸리는 업무, 희망 PC 대수'],
    ['보유·이용 기간', '신청한 날부터 1년'],
    ['거부할 권리와 불이익', '동의하지 않아도 무료 체험을 신청할 수 있습니다. 그때는 (선택) 문항의 답을 저장하지 않습니다.'],
  ],
} as const

interface ConsentProps {
  id: string
  kind: keyof typeof NOTICES
  legend: string
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  error?: string
}

/** 개인정보 동의 한 가지(안내 네 줄과 체크 칸). 필수와 선택을 따로 받는다 */
export function Consent({ id, kind, legend, label, checked, onChange, error }: ConsentProps) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-ink">{legend}{kind === 'required' && <span className="ml-1 text-seal">*</span>}</p>
      <dl className="space-y-2 rounded-md border border-rule bg-paper p-4 text-sm leading-relaxed text-ink-soft break-keep">
        {NOTICES[kind].map(([term, desc]) => (
          <div key={term}><dt className="font-semibold text-ink">{term}</dt><dd>{desc}</dd></div>
        ))}
      </dl>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 accent-pen" />
        {label}
      </label>
      {error && <p role="alert" className="text-xs font-medium text-seal">{error}</p>}
    </div>
  )
}
