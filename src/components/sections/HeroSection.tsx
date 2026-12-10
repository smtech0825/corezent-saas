/**
 * @컴포넌트: HeroSection
 * @설명: 랜딩 히어로 — 큰 제목 → 설명 → 버튼 → 신뢰 요소 → 초안 타이핑 데모.
 *        문서번호·결재란·「제목」 라벨 같은 공문 소품은 2026-12-10 걷어냈다
 *        (장난처럼 보여 전문성을 깎는다는 점검 결과 — UI개선_점검보고서 §1-3).
 *        텍스트는 DB(front_content) 우선, 없으면 GenieWork 기본값.
 */

import Button from '@/components/ui/Button'
import HeroDraftDemo from '@/components/sections/HeroDraftDemo'
import { HERO_DEFAULTS } from '@/lib/front-defaults'

export interface HeroContent {
  badge?: string | null
  headline1?: string | null
  headline2?: string | null
  subtext?: string | null
  cta1_text?: string | null
  cta1_href?: string | null
  cta2_text?: string | null
  cta2_href?: string | null
}

interface Props {
  content?: HeroContent
}

// 예비값 단일 출처 — lib/front-defaults.ts (관리자 편집기 초기값과 반드시 동일해야 함)
const defaults: Required<HeroContent> = HERO_DEFAULTS

export default function HeroSection({ content }: Props) {
  const c: Required<HeroContent> = {
    ...defaults,
    ...Object.fromEntries(
      Object.entries(content ?? {}).filter(([, v]) => v != null && v !== '')
    ),
  }

  return (
    <section id="hero" className="border-b border-rule">
      {/* 위 여백 — 결재란(약 150px)이 있던 자리를 비운 만큼 늘려 제목이 메뉴에 붙지 않게 한다 */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 pb-16 sm:pb-24 flex flex-col items-center text-center">

        {/* 제목 — 중앙 정렬 */}
        <div className="flex flex-col items-center animate-fade-up">
          <p className="mb-5 font-sans text-sm font-medium text-pen">{c.badge}</p>
          {/* 밑줄 간격은 글자 크기에 비례(0.22em) — 고정 8px일 때 PC 큰 글씨에서 획이 밑줄에 닿았다.
              1024px 미만에선 둘째 줄이 다시 꺾여 밑줄이 아랫줄 글자에 붙으므로 줄 간격도 넓힌다. */}
          <h1 className="font-serif font-black text-4xl sm:text-6xl lg:text-7xl leading-[1.3] lg:leading-[1.18] tracking-tight text-ink break-keep">
            {c.headline1}
            <br />
            <span className="underline decoration-pen/80 decoration-4 sm:decoration-[6px] underline-offset-[0.22em]">
              {c.headline2}
            </span>
          </h1>
          <p className="mt-6 max-w-2xl text-base sm:text-lg leading-relaxed text-ink-soft break-keep">
            {c.subtext}
          </p>
        </div>

        {/* CTA */}
        <div className="mt-9 flex flex-col sm:flex-row justify-center gap-3 animate-fade-up" style={{ animationDelay: '0.2s' }}>
          <Button href={c.cta1_href ?? '#'} size="lg">{c.cta1_text}</Button>
          <Button href={c.cta2_href ?? '#'} variant="outline" size="lg">{c.cta2_text}</Button>
        </div>

        {/* 신뢰 요소 */}
        <div className="mt-8 flex flex-wrap justify-center gap-2.5 animate-fade-up" style={{ animationDelay: '0.28s' }}>
          {['계산은 코드가', '자료는 내 PC에', '한글·PDF 바로 출력', '조달청 등록 제품'].map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-2 rounded border border-rule bg-paper-shade px-3 py-1 font-sans text-xs text-ink-soft"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-pen shrink-0" />
              {item}
            </span>
          ))}
        </div>

        {/* 초안 자동 작성 데모 — 문서는 좌측 정렬 유지(가독성), 블록만 중앙 */}
        <div className="mt-14 w-full flex justify-center animate-fade-up" style={{ animationDelay: '0.36s' }}>
          <HeroDraftDemo />
        </div>
      </div>
    </section>
  )
}
