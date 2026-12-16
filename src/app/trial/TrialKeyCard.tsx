'use client'

/**
 * @컴포넌트: TrialKeyCard
 * @설명: 받은 체험 키 상자 — 키·복사·마지막 날, 쓸 수 있으면 설치 파일·설명서 단추와 두 줄 순서,
 *        끝났으면 줄 그은 키와 [요금 보기]. 방금 받은 키(fresh)와 이미 받은 키를 같은 모양으로 보여 준다.
 */

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import Button from '@/components/ui/Button'
import { isTrialOver, trialDateLabel } from '@/lib/trial'

interface Props {
  trial: { key: string; expiresAt: string | null; isActive: boolean }
  /** 방금 받은 키면 true(제목·안내가 달라진다) */
  fresh: boolean
  /** 설치 파일 주소 — 없으면 다운로드 화면으로 */
  installUrl: string | null
}

const CARD = 'border border-rule bg-paper-raised rounded-xl p-5 sm:p-6 text-center'

export default function TrialKeyCard({ trial, fresh, installUrl }: Props) {
  const [copied, setCopied] = useState(false)
  const over = isTrialOver(trial)
  const until = trial.expiresAt ? trialDateLabel(trial.expiresAt) : null

  /** 키를 클립보드에 넣고 2초 동안 「복사됨」을 보여 준다 */
  async function copy() {
    try {
      await navigator.clipboard.writeText(trial.key)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* 복사가 막힌 브라우저 — 키는 화면에 그대로 있다 */ }
  }

  if (over) {
    return (
      <div className={CARD}>
        <p className="text-base font-bold text-ink mb-3">체험 기간이 끝났습니다</p>
        <p className="inline-block rounded-lg border border-rule bg-paper px-4 py-3 font-mono text-lg tracking-wider text-ink-faint line-through">
          {trial.key}
        </p>
        <p className="mt-3 text-sm text-danger break-keep">
          {until ? `체험 기간이 ${until}에 끝났습니다. ` : ''}체험 키는 한 분당 한 번만 드립니다.
        </p>
        <div className="mt-5 flex justify-center">
          <Button href="/pricing" size="lg" className="w-full sm:w-auto">요금 보기</Button>
        </div>
      </div>
    )
  }

  return (
    <div className={CARD}>
      <p className="text-base font-bold text-ink mb-3">{fresh ? '체험 키가 나왔습니다' : '이미 받으신 체험 키입니다'}</p>
      <div className="inline-flex items-center gap-3 rounded-lg border border-rule bg-paper px-4 py-3">
        <span className="font-mono text-lg tracking-wider text-ink select-all">{trial.key}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 text-sm font-semibold text-pen border border-pen/40 rounded px-2.5 py-1 hover:bg-pen/5 transition-colors"
          aria-label="체험 키 복사"
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          {copied ? '복사됨' : '복사'}
        </button>
      </div>
      <p className="mt-3 text-sm text-ink-soft break-keep">
        {until ? `${until}까지 쓸 수 있습니다 · ` : ''}
        {fresh ? '가입하신 메일로도 보내 드립니다' : '체험 키는 한 번만 드립니다'}
      </p>
      <div className="mt-5 flex flex-col sm:flex-row gap-3 justify-center">
        <Button href={installUrl ?? '/download'} external={Boolean(installUrl)} size="lg" className="w-full sm:w-auto">
          설치 파일 받기
        </Button>
        <Button href="/guide" variant="outline" size="lg" className="w-full sm:w-auto">사용 설명서</Button>
      </div>
      <ol className="mt-5 inline-block text-left text-sm text-ink-soft space-y-1 break-keep">
        <li>1. 설치 파일을 받아 PC에 설치합니다.</li>
        <li>2. 프로그램을 처음 열면 나오는 칸에 위 키를 넣습니다.</li>
      </ol>
    </div>
  )
}
