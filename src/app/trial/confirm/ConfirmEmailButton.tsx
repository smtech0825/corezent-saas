'use client'

/**
 * @컴포넌트: ConfirmEmailButton
 * @설명: 이메일 확인을 끝내는 단추. 성공하면 체험 신청 화면으로 간다.
 */

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import { confirmTrialEmail } from '../gate-actions'

export default function ConfirmEmailButton({ token }: { token: string }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  /** 서버에 확인을 요청한다 */
  function confirm() {
    setError('')
    startTransition(async () => {
      try {
        const res = await confirmTrialEmail(token)
        if (res.ok) router.replace('/trial')
        else setError(res.message)
      } catch {
        setError('연결이 끊겼습니다. 다시 눌러 주세요.')
      }
    })
  }

  return (
    <>
      <p className="mb-4 text-base text-ink-soft break-keep">아래 단추를 누르면 이메일 확인이 끝납니다.</p>
      <Button onClick={confirm} disabled={pending} size="lg" className="w-full sm:w-auto">
        {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
        이메일 확인하기
      </Button>
      {error && (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-sm text-danger break-keep">{error}</p>
          <Button href="/trial" variant="ghost" size="sm">체험 신청 화면으로</Button>
        </div>
      )}
    </>
  )
}
