'use client'

/**
 * @컴포넌트: TrialSurvey
 * @설명: 체험 신청 2단계 설문. 낸 뒤에는 접수 안내와 [체험 키 받기]를 보이고, 체험 키를 받기 전에는 [답 고치기]로 다시 연다.
 *        검사 규칙은 lib/trial-survey.ts 한 곳에 있고 서버가 다시 검사한다.
 */

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Input'
import {
  DOC_TYPES, FEEDBACK_FORM_URL, MAC_MESSAGE, NO_FEEDBACK_MESSAGE, ORG_TYPES, OTHER, PC_COUNTS, PC_ENVS, PC_ENV_MAC,
  validateSurvey, type SurveyErrors, type SurveyInput,
} from '@/lib/trial-survey'
import { saveTrialSurvey } from './gate-actions'
import { ChoiceGroup, PrivacyNotice } from './SurveyParts'
import TrialClaim from './TrialClaim'

const CARD = 'border border-rule bg-paper-raised rounded-xl p-5 sm:p-6'
const YES = '네'
const NO = '아니오'

/** 오류가 난 첫 칸으로 옮길 때 쓰는 화면 순서 */
const ORDER: (keyof SurveyInput)[] = [
  'orgName', 'orgType', 'orgTypeOther', 'department', 'applicantName', 'docTypes', 'docOther', 'hardestTask', 'pcCount', 'pcEnv', 'feedbackAgreed', 'privacyAgreed',
]

interface Props {
  initial: SurveyInput
  email: string
  submitted: boolean
  /** 아래 둘은 신청서를 낸 뒤 [체험 키 받기]에 넘긴다 */
  rules: React.ReactNode
  installUrl: string | null
}

export default function TrialSurvey({ initial, email, submitted, rules, installUrl }: Props) {
  const router = useRouter()
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<SurveyErrors>({})
  const [message, setMessage] = useState('')
  const [editing, setEditing] = useState(!submitted)
  const [pending, startTransition] = useTransition()

  /** 한 칸을 바꾸고 그 칸의 오류를 지운다 */
  function set<K extends keyof SurveyInput>(key: K, value: SurveyInput[K]) {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  /** 오류를 보이고 첫 오류 칸으로 옮긴다 */
  function showErrors(next: SurveyErrors) {
    setErrors(next)
    const first = ORDER.find((k) => next[k])
    if (first) document.getElementById(`ts-${first}`)?.focus()
  }

  /** 검사한 뒤 저장한다 */
  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage('')
    const { value, errors: found } = validateSurvey(form)
    if (Object.keys(found).length > 0) { showErrors(found); return }
    startTransition(async () => {
      try {
        const res = await saveTrialSurvey(value)
        if (!res.ok) {
          setMessage(res.message)
          if (res.errors) showErrors(res.errors)
          return
        }
        setEditing(false)
        router.refresh()
      } catch {
        setMessage('연결이 끊겼습니다. 다시 눌러 주세요.')
      }
    })
  }

  if (!editing) {
    return (
      <TrialClaim
        rules={rules} email={email} installUrl={installUrl}
        received={
          <div className="mb-5" role="status">
            <h2 className="text-lg font-bold text-ink">신청서를 받았습니다</h2>
            <p className="mt-2 text-base text-ink-soft break-keep">이제 체험 키를 받을 수 있습니다. 키를 받은 뒤에는 답을 고칠 수 없습니다.</p>
            <div className="mt-3"><Button variant="outline" onClick={() => setEditing(true)}>답 고치기</Button></div>
          </div>
        }
      />
    )
  }

  const macError = form.pcEnv === PC_ENV_MAC ? MAC_MESSAGE : errors.pcEnv
  const feedbackError = form.feedbackAgreed === false ? NO_FEEDBACK_MESSAGE : errors.feedbackAgreed

  return (
    <form onSubmit={submit} noValidate className={`${CARD} space-y-6`}>
      <div>
        <h2 className="text-lg font-bold text-ink">체험 신청서</h2>
        <p className="mt-1 text-sm text-ink-soft"><span className="text-seal">*</span> 표시는 꼭 써 주세요.</p>
      </div>

      <Field label="1. 소속 기관명" htmlFor="ts-orgName" required error={errors.orgName}>
        <Input id="ts-orgName" maxLength={100} placeholder="예: ○○시청, ○○구청, ○○도시개발공사" value={form.orgName} onChange={(e) => set('orgName', e.target.value)} />
      </Field>

      <ChoiceGroup id="ts-orgType" legend="2. 소속 유형" type="radio" options={ORG_TYPES} selected={[form.orgType]} onPick={(o) => set('orgType', o)} error={errors.orgType}>
        {form.orgType === OTHER && (
          <Field label="소속 유형 직접 입력" htmlFor="ts-orgTypeOther" required error={errors.orgTypeOther} className="mt-3 flex flex-col gap-1.5">
            <Input id="ts-orgTypeOther" maxLength={100} value={form.orgTypeOther} onChange={(e) => set('orgTypeOther', e.target.value)} />
          </Field>
        )}
      </ChoiceGroup>

      <Field label="3. 부서명" htmlFor="ts-department" required error={errors.department}>
        <Input id="ts-department" maxLength={100} placeholder="예: 기획예산과, 총무과" value={form.department} onChange={(e) => set('department', e.target.value)} />
      </Field>

      <Field label="4. 성함" htmlFor="ts-applicantName" required error={errors.applicantName}>
        <Input id="ts-applicantName" maxLength={100} autoComplete="name" value={form.applicantName} onChange={(e) => set('applicantName', e.target.value)} />
      </Field>

      <Field label="5. 연락받을 이메일" htmlFor="ts-email" hint="안내 메일을 support@corezent.com 에서 보내드립니다.">
        <Input id="ts-email" type="email" value={email} readOnly className="bg-paper" />
      </Field>

      <ChoiceGroup
        id="ts-docTypes" legend="6. 주로 만드는 문서 (여러 개 고를 수 있습니다)" type="checkbox" options={DOC_TYPES} selected={form.docTypes}
        onPick={(o) => set('docTypes', form.docTypes.includes(o) ? form.docTypes.filter((d) => d !== o) : [...form.docTypes, o])}
        error={errors.docTypes}
      >
        {form.docTypes.includes(OTHER) && (
          <Field label="문서 직접 입력" htmlFor="ts-docOther" required error={errors.docOther} className="mt-3 flex flex-col gap-1.5">
            <Input id="ts-docOther" maxLength={100} value={form.docOther} onChange={(e) => set('docOther', e.target.value)} />
          </Field>
        )}
      </ChoiceGroup>

      <Field label="7. 가장 시간이 오래 걸리는 업무 한 가지 (선택)" htmlFor="ts-hardestTask" hint="어떤 점이 가장 힘든지 자유롭게 써 주세요." error={errors.hardestTask}>
        <Textarea id="ts-hardestTask" maxLength={1000} value={form.hardestTask} onChange={(e) => set('hardestTask', e.target.value)} />
      </Field>

      <ChoiceGroup id="ts-pcCount" legend="8. 사용 희망 PC 대수" type="radio" options={PC_COUNTS} selected={[form.pcCount]} onPick={(o) => set('pcCount', o)} error={errors.pcCount} />

      <ChoiceGroup id="ts-pcEnv" legend="9. 사용하실 PC 환경" type="radio" options={PC_ENVS} selected={[form.pcEnv]} onPick={(o) => set('pcEnv', o)} error={macError} />

      <ChoiceGroup
        id="ts-feedbackAgreed" legend="10. 무료 체험판은 사용하신 후 피드백을 남겨 주시는 조건입니다." type="radio" options={[YES, NO]}
        selected={form.feedbackAgreed === null ? [] : [form.feedbackAgreed ? YES : NO]} onPick={(o) => set('feedbackAgreed', o === YES)} error={feedbackError}
      >
        <a href={FEEDBACK_FORM_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-pen underline underline-offset-4">사용 피드백 남기러 가기</a>
      </ChoiceGroup>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">11. 개인정보 수집·이용 동의<span className="ml-1 text-seal">*</span></p>
        <PrivacyNotice />
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink">
          <input id="ts-privacyAgreed" type="checkbox" checked={form.privacyAgreed} onChange={(e) => set('privacyAgreed', e.target.checked)} className="size-4 shrink-0 accent-pen" />
          개인정보 수집·이용에 동의합니다.
        </label>
        {errors.privacyAgreed && <p role="alert" className="text-xs font-medium text-seal">{errors.privacyAgreed}</p>}
      </div>

      <div>
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
          신청서 내기
        </Button>
        {message && <p role="alert" className="mt-3 text-sm text-danger break-keep">{message}</p>}
      </div>
    </form>
  )
}
