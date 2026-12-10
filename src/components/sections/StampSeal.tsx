'use client'

/**
 * @컴포넌트: StampSeal
 * @설명: 인주(印朱) 사각 직인 — 화면에 들어오면 살짝 눌러 찍히는 애니메이션.
 *        2026-12-10 대표님 승인 시안 B안(design-concepts/hero-seal-refine.html):
 *        이중 테두리 사각형 + 글자로 칸을 채움 + 인주 질감(가장자리 흔들림·잉크 빠진 점).
 *        IntersectionObserver 미지원/모션 최소화 환경에서는 즉시 찍힌 상태로 표시.
 */

import { useEffect, useRef, useState } from 'react'

interface StampSealProps {
  /** 도장 안에 들어갈 두 줄 텍스트 (기본: 지니워크 / 도입인) */
  line1?: string
  line2?: string
  className?: string
}

/** 인주색 — 페이퍼 토큰 seal(#C93A2C)과 같다. SVG 속성이라 CSS 변수 대신 값으로 둔다 */
const SEAL_RED = '#C93A2C'
/** 질감 필터 id — 직인은 홈 맨 아래 한 곳에만 쓰이므로 고정 id로 충분하다 */
const INK_FILTER_ID = 'stamp-seal-ink'

export default function StampSeal({ line1 = '지니워크', line2 = '도입인', className = '' }: StampSealProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const [stamped, setStamped] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!('IntersectionObserver' in window)) {
      setStamped(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          setStamped(true)
        }
      },
      { threshold: 0.4 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <span
      ref={ref}
      className={`inline-block w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] mix-blend-multiply pointer-events-none select-none ${stamped ? 'animate-stamp' : 'opacity-0'} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        <defs>
          {/* 인주 질감 — 가장자리를 살짝 흔들고, 잉크가 덜 묻은 점을 드문드문 낸다 */}
          <filter id={INK_FILTER_ID} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="wobble" />
            <feDisplacementMap in="SourceGraphic" in2="wobble" scale="1.7" xChannelSelector="R" yChannelSelector="G" result="shaped" />
            <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="12" result="grain" />
            <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 7.4" result="mask" />
            <feComposite in="shaped" in2="mask" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#${INK_FILTER_ID})`} fill="none" stroke={SEAL_RED}>
          <rect x="5" y="5" width="90" height="90" rx="5" strokeWidth="3.6" />
          <rect x="11" y="11" width="78" height="78" rx="2.5" strokeWidth="1.1" />
          {/* 안쪽 네모(11~89)를 글자가 꽉 채우도록 두 줄 폭을 68로 맞춘다 */}
          <text
            x="16" y="46" fill={SEAL_RED} stroke="none"
            fontFamily="var(--font-serif-kr), 'Noto Serif KR', serif" fontWeight="900" fontSize="22"
            textLength="68" lengthAdjust="spacingAndGlyphs"
          >
            {line1}
          </text>
          <text
            x="16" y="77" fill={SEAL_RED} stroke="none"
            fontFamily="var(--font-serif-kr), 'Noto Serif KR', serif" fontWeight="900" fontSize="22"
            textLength="68" lengthAdjust="spacing"
          >
            {line2}
          </text>
        </g>
      </svg>
    </span>
  )
}
