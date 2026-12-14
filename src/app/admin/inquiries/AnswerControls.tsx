'use client'

/**
 * @컴포넌트: AnswerControls
 * @설명: 비회원 문의를 펼쳤을 때의 [메일로 답장]·[답변함으로 표시]/되돌리기(수정계획 5-6).
 *        [메일로 답장]은 메일 프로그램을 「Re: 제목」으로 연다. 메일 주소에 ?·& 같은 글자가 있으면
 *        받는 사람 외의 칸이 끼어들 수 있어 그런 주소는 링크를 만들지 않는다(주소는 위에 그대로 보인다).
 */

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { setInquiryAnswered } from './actions'

interface Props {
  id: string
  email: string
  subject: string
  answered: boolean
}

/** 메일 링크에 그대로 넣어도 되는 평범한 주소인지 */
const SAFE_MAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

const OUTLINE = 'text-pen border border-pen/30 hover:border-pen/60 rounded-lg px-2.5 py-1.5 transition-colors'

export default function AnswerControls({ id, email, subject, answered }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  /** 표시·되돌리기를 저장하고 목록(배지·숫자)을 다시 읽는다 */
  function toggle(next: boolean) {
    startTransition(async () => {
      const msg = await setInquiryAnswered(id, next).catch(() => '연결이 끊겼습니다. 다시 눌러 주세요.')
      setError(msg ?? '')
      if (!msg) router.refresh()
    })
  }

  return (
    <>
      {SAFE_MAIL.test(email) && (
        <a href={`mailto:${email}?subject=${encodeURIComponent(`Re: ${subject}`)}`} className={OUTLINE}>
          메일로 답장 ↗
        </a>
      )}
      {answered ? (
        <span className="text-ink-faint">
          답변함으로 표시했습니다 ·{' '}
          <button type="button" onClick={() => toggle(false)} disabled={pending}
            className="underline underline-offset-2 hover:text-ink disabled:opacity-50">
            되돌리기
          </button>
        </span>
      ) : (
        <button type="button" onClick={() => toggle(true)} disabled={pending}
          className="inline-flex items-center gap-1.5 text-white bg-mark hover:brightness-95 rounded-lg px-3 py-1.5 font-semibold transition-colors disabled:opacity-60">
          {pending && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
          답변함으로 표시
        </button>
      )}
      {error && <span className="text-danger" role="alert">{error}</span>}
    </>
  )
}
