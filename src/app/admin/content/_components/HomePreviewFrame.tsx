'use client'

/**
 * @컴포넌트: HomePreviewFrame
 * @설명: 홈 편집 화면 아래 「미리보기」 상자(2026-12-14 수정계획 5-10, 대표님 「만들어서 넣으면 보이게」).
 *        공개 홈 부품(HeroSection·CTASection)을 children으로 받아 입력값 그대로 그린다 — 공개 홈 코드는 건드리지 않는다.
 *  - PC(1024px 이상): 홈 PC 화면 폭(1280px)으로 그린 뒤 상자 폭에 맞게 줄인다(CSS zoom).
 *    그보다 좁은 화면은 줄이지 않는다(휴대폰이면 휴대폰 모양 그대로).
 *  - inert: 미리보기 안 버튼·링크가 눌리거나 Tab으로 잡히지 않게 — 잘못 눌러 쓰던 내용을 잃는 사고 방지.
 *  - 브라우저에서만 그린다: 히어로 문서번호 날짜가 서버(UTC)와 브라우저(한국 시간)에서 달라
 *    생기는 하이드레이션 불일치를 피하려고.
 *  - accent-pen: 관리자 강조색(빨강) 대신 공개 홈과 같은 파랑.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'

/** 홈 PC 화면을 그릴 폭 — 이 폭으로 그린 뒤 상자 폭에 맞춰 줄인다 */
const CANVAS_WIDTH = 1280

interface Props {
  children: ReactNode
}

export default function HomePreviewFrame({ children }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  // null = 아직 브라우저에서 재기 전(그리지 않음)
  const [fit, setFit] = useState<{ wide: boolean; zoom: number } | null>(null)

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const update = () => {
      const wide = window.matchMedia('(min-width: 1024px)').matches
      setFit({ wide, zoom: wide ? box.clientWidth / CANVAS_WIDTH : 1 })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(box)
    return () => ro.disconnect()
  }, [])

  return (
    <section className="border border-rule bg-paper-raised rounded-card p-4 sm:p-6 space-y-3" aria-label="미리보기">
      <div className="flex items-baseline justify-between gap-x-3 gap-y-1 flex-wrap">
        <h2 className="text-base font-bold text-ink">미리보기</h2>
        <p className="text-xs text-ink-faint">입력하는 대로 바뀝니다. 저장을 눌러야 홈에 나옵니다.</p>
      </div>
      <div ref={boxRef} className="border border-rule rounded-lg overflow-hidden bg-paper">
        {fit && (
          <div
            inert
            className="theme-paper accent-pen bg-paper font-sans text-ink select-none"
            style={fit.wide ? { width: CANVAS_WIDTH, zoom: fit.zoom } : undefined}
          >
            {children}
          </div>
        )}
      </div>
    </section>
  )
}
