'use client'

/**
 * @컴포넌트: TrialEmailVerify
 * @설명: 체험 신청 1단계. 이메일이 없거나 확인되지 않은 회원이 주소를 넣고 확인 메일을 받는다.
 *        간격과 횟수는 서버가 막는다(gate-actions.ts).
 */

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Input'
import { sendTrialEmailLink } from './gate-actions'

export default function TrialEmailVerify({ initialEmail, alreadySent }: { initialEmail: string; alreadySent: boolean }) {
  const [email, setEmail] = useState(initialEmail)
  const [sent, setSent] = useState(alreadySent)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  /** 확인 메일을 요청한다(처음과 다시 보내기가 같은 일이다) */
  function send(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setNotice('')
    startTransition(async () => {
      try {
        const res = await sendTrialEmailLink(email)
        if (!res.ok) { setError(res.message); return }
        setSent(true)
        setNotice('확인 메일을 보냈습니다. 메일의 「이메일 확인하기」를 눌러 주세요.')
      } catch {
        setError('연결이 끊겼습니다. 다시 눌러 주세요.')
      }
    })
  }

  return (
    <form onSubmit={send} className="border border-rule bg-paper-raised rounded-xl p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">이메일 확인</h2>
        <p className="mt-1 text-base text-ink-soft break-keep">연락받으실 이메일을 확인한 뒤 신청서를 쓸 수 있습니다.</p>
      </div>
      <Field label="이메일" htmlFor="trial-email" required error={error}>
        <Input id="trial-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
        {sent ? '확인 메일 다시 보내기' : '확인 메일 보내기'}
      </Button>
      {notice && <p role="status" className="text-sm text-ok break-keep">{notice}</p>}
      {sent && <p className="text-sm text-ink-soft break-keep">메일이 보이지 않으면 스팸함도 확인해 주세요.</p>}
    </form>
  )
}
