'use client'

/**
 * @컴포넌트: ScrollTopButton
 * @설명: 상품 상세 페이지 플로팅 '맨 위로' 버튼.
 *        일정 스크롤(THRESHOLD) 이상 내려가면 부드럽게 나타나고, 하단 고정 구매 바(--buy-bar-h) 바로 위
 *        오른쪽 아래에 위치한다(바가 없으면 하단 기본 여백). 클릭 시 페이지 최상단으로 부드럽게 이동한다.
 *        휴대폰(lg 미만)은 글자 없는 동그란 버튼이고, 위로 올릴 때만 보인다 — 내려 읽는 동안
 *        본문 오른쪽 끝을 덮던 문제(2026-12-14 수정계획 2-1). PC는 예전 그대로(글자 알약, 내려가면 늘 보임).
 */

import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

// 이 정도 내려가면 버튼 노출(px)
const THRESHOLD = 400
// 이만큼 넘게 움직여야 방향을 바꾼다(px) — 관성 스크롤 끝자락에 깜빡이지 않게
const DIRECTION_SLACK = 8

const HIDDEN = 'opacity-0 translate-y-3 pointer-events-none'
const HIDDEN_ON_PHONE = 'max-lg:opacity-0 max-lg:translate-y-3 max-lg:pointer-events-none'

export default function ScrollTopButton() {
  const [past, setPast] = useState(false)
  const [goingUp, setGoingUp] = useState(false)

  // 스크롤 위치·방향을 구독 (passive 리스너로 스크롤 성능 영향 최소화)
  useEffect(() => {
    let lastY = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      setPast(y > THRESHOLD)
      if (Math.abs(y - lastY) > DIRECTION_SLACK) {
        setGoingUp(y < lastY)
        lastY = y
      }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const state = !past ? HIDDEN : goingUp ? '' : HIDDEN_ON_PHONE

  return (
    <button
      type="button"
      aria-label="맨 위로"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      // 구매 바 바로 위 오른쪽 아래 — bottom은 바 높이(--buy-bar-h)+간격, 바가 없으면 24px 기본 여백.
      // 좌우는 본문 패딩(px-4 sm:px-6)과 같은 기준선. 휴대폰은 44px 동그라미, PC는 글자 알약.
      style={{ bottom: 'calc(var(--buy-bar-h, 24px) + 16px)' }}
      className={`fixed right-4 sm:right-6 z-[55] inline-flex items-center justify-center gap-1.5 rounded-full border border-rule bg-paper/95 backdrop-blur w-11 h-11 lg:w-auto lg:h-auto lg:px-4 lg:py-2 text-xs font-semibold text-ink-soft shadow-[0_4px_16px_rgba(35,39,46,0.14)] transition-all duration-300 hover:text-ink hover:border-pen/40 ${state}`}
    >
      <ArrowUp size={14} />
      <span className="max-lg:hidden">맨 위로</span>
    </button>
  )
}
