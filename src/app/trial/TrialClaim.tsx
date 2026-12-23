'use client'

/**
 * @컴포넌트: TrialClaim
 * @설명: [체험 키 받기] 단추. 누르면 서버 기능(claimTrialKey)을 부르고 결과(키 상자·오늘 마감·오류)를 같은 자리에 그린다.
 *        누르는 동안은 단추를 잠가 두 번 요청하지 않는다(서버도 같은 회원에게 키를 한 줄만 만든다).
 */

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import { claimTrialKey, type ClaimView } from './actions'
import TrialKeyCard from './TrialKeyCard'

interface Props {
  /** 조건 목록(서버가 그린 것) — 받기 전 상자 위쪽에 그대로 둔다 */
  rules: React.ReactNode
  /** 키를 보낼 가입 메일(안내 문구용) */
  email: string
  installUrl: string | null
  /** 신청서를 낸 뒤에만 : 단추 위에 보일 접수 안내와 [답 고치기] */
  received?: React.ReactNode
}

const CARD = 'border border-rule bg-paper-raised rounded-xl p-5 sm:p-6 text-center'

export default function TrialClaim({ rules, email, installUrl, received }: Props) {
  const [view, setView] = useState<ClaimView | null>(null)
  const [pending, startTransition] = useTransition()

  /** 서버에 발급을 요청한다 — 응답이 끊기면 다시 누를 수 있게 오류로 돌려놓는다 */
  function claim() {
    startTransition(async () => {
      try {
        setView(await claimTrialKey())
      } catch {
        setView({ status: 'error', message: '연결이 끊겼습니다. 다시 눌러 주세요.' })
      }
    })
  }

  if (view?.status === 'ok') return <TrialKeyCard trial={view.trial} fresh={view.fresh} installUrl={installUrl} />

  if (view?.status === 'sold_out') {
    return (
      <div className={CARD}>
        <p className="text-base font-bold text-ink mb-2">오늘 준비한 체험 키가 모두 나갔습니다</p>
        <p className="text-base text-ink-soft break-keep">내일 다시 와 주세요. 한국 시각 밤 12시가 지나면 다시 받을 수 있습니다.</p>
      </div>
    )
  }

  return (
    <div className={CARD}>
      {received}
      {rules}
      <div className="mt-5">
        <Button onClick={claim} disabled={pending} size="lg" className="w-full sm:w-auto">
          {pending && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
          체험 키 받기
        </Button>
      </div>
      {view?.status === 'error' ? (
        <p className="mt-3 text-sm text-danger break-keep" role="alert">{view.message}</p>
      ) : (
        <p className="mt-3 text-sm text-ink-faint break-keep">
          받은 키는 이 화면에 바로 나오고, {received ? '확인하신' : '가입하신'} 메일({email})로도 보내 드립니다.
        </p>
      )}
    </div>
  )
}
