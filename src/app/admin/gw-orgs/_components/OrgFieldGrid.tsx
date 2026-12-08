'use client'

/**
 * @컴포넌트: OrgFieldGrid
 * @설명: 기관 라이선스 입력 칸 묶음 — 기관 발급 화면과 같은 칸·같은 문구·같은 빠른 채우기를
 *        수정 폼과 대량 발급 폼이 함께 쓴다. 칸 정의(라벨·안내문)는 발급 화면의
 *        orgLicenseFields.ts, 날짜 규칙은 정본 이식 모듈(orgLicenseSql.ts)에서 가져온다(사본 금지).
 *        기관 발급 화면(OrgIssueClient)은 대표님이 쓰시는 화면이라 손대지 않고 그대로 둔다.
 */

import {
  type OrgLicenseInput, type FieldMark, ymd, nextMonthFirst, oneYearEnd,
} from '@/app/admin/org-license/_lib/orgLicenseSql'
import { FIELD_SECTIONS, type FieldChip } from '@/app/admin/org-license/_lib/orgLicenseFields'
import { INPUT_CLS, LABEL_CLS, HINT_CLS, CARD_CLS, CARD_TITLE_CLS } from '@/app/admin/gw-keys/_lib/formUi'

interface Props {
  input: OrgLicenseInput
  onChange: (key: keyof OrgLicenseInput, value: string) => void
  /** 검증 결과(정본 validateInput) — 칸마다 마지막 표식을 보여 준다 */
  marks: FieldMark[]
  /** 그리지 않을 칸(대량 발급의 키·기관명 등) */
  hide?: readonly (keyof OrgLicenseInput)[]
  /** 칸 아래에 덧붙일 안내(수정 화면의 충전 안내 등) */
  notes?: Partial<Record<keyof OrgLicenseInput, string>>
  /** 입력칸 id 앞머리 — 한 화면에 폼이 둘일 때 겹치지 않게 */
  idPrefix: string
}

export default function OrgFieldGrid({ input, onChange, marks, hide = [], notes = {}, idPrefix }: Props) {
  /** 빠른 채우기 — 발급 화면과 같은 규칙(날짜 계산은 정본 함수만) */
  function runChip(key: keyof OrgLicenseInput, chip: FieldChip) {
    const a = chip.action
    if (a.type === 'set') onChange(key, a.value)
    else if (a.type === 'today') onChange('contract_start', ymd(new Date()))
    else if (a.type === 'nextMonth') onChange('contract_start', nextMonthFirst())
    else if (a.type === 'oneYear') { const e = oneYearEnd(input.contract_start.trim()); if (e) onChange('contract_end', e) }
    else if (a.type === 'syncMonth') { const s = input.contract_start.trim(); if (s) onChange('credit_start_month', s.slice(0, 7)) }
  }

  const markFor = (key: string) => marks.filter((m) => m.field === key).slice(-1)[0]

  return (
    <>
      {FIELD_SECTIONS.map((sec) => {
        const fields = sec.fields.filter((f) => !hide.includes(f.key))
        if (fields.length === 0) return null
        return (
          <div key={sec.title} className={CARD_CLS}>
            <h2 className={CARD_TITLE_CLS}>{sec.title}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {fields.map((f) => {
                const mk = markFor(f.key)
                // 키를 새로 만드는 버튼은 여기서 쓰지 않는다(키는 서버가 만들거나 이미 정해져 있다)
                const chips = (f.chips ?? []).filter((c) => c.action.type !== 'genKey')
                return (
                  <div key={f.key} className={`border rounded-lg p-3 ${mk?.kind === 'err' ? 'border-caution/50' : 'border-rule'}`}>
                    <label className={LABEL_CLS} htmlFor={`${idPrefix}-${f.key}`}>
                      {f.label} <span className="font-mono font-normal text-ink-faint">{f.key}</span>
                      {f.required ? <span className="text-caution ml-0.5">*</span> : <span className="text-ink-faint font-normal ml-1">선택</span>}
                    </label>
                    <input
                      id={`${idPrefix}-${f.key}`}
                      type={f.type ?? 'text'}
                      value={input[f.key]}
                      onChange={(e) => onChange(f.key, e.target.value)}
                      placeholder={f.placeholder}
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      className={INPUT_CLS}
                    />
                    {f.hint && <p className={HINT_CLS}>{f.hint}</p>}
                    {notes[f.key] && <p className={`${HINT_CLS} text-ink-soft`}>{notes[f.key]}</p>}
                    {mk && (
                      <p className={`text-[11px] mt-1 font-semibold ${mk.kind === 'err' ? 'text-caution' : 'text-ink-soft'}`}>{mk.msg}</p>
                    )}
                    {chips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {chips.map((c) => (
                          <button key={c.label} type="button" onClick={() => runChip(f.key, c)}
                            className="text-[11px] border border-rule rounded-full px-2.5 py-0.5 text-ink-soft hover:text-ink hover:border-ink-faint transition-colors">
                            {c.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </>
  )
}
