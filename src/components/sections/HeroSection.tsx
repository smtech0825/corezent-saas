/**
 * @컴포넌트: HeroSection
 * @설명: 랜딩 히어로 — "페이지 = 한 장의 기안문" 컨셉.
 *        문서번호·결재란(로드 시 볼펜 서명 애니메이션)·제목 서식·초안 타이핑 데모.
 *        텍스트는 DB(front_content) 우선, 없으면 GenieWork 기본값.
 */

import Button from '@/components/ui/Button'
import { FieldLabel } from '@/components/ui/Section'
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
  /** 바로 아래가 「믿을 근거」 상자면 맨 아래 가로줄을 뺀다 — 화면 끝까지 가는 선이 상자 위에 남지 않게(2026-12-15) */
  noBottomRule?: boolean
}

// 예비값 단일 출처 — lib/front-defaults.ts (관리자 편집기 초기값과 반드시 동일해야 함)
const defaults: Required<HeroContent> = HERO_DEFAULTS

/** 결재란 서명 — 2026-12-10 대표님 승인 시안 A안(design-concepts/hero-seal-refine.html).
 *  칸마다 생김새가 다른 손서명(큰 첫 획 + 이어 쓴 글씨)과 밑줄 한 번. viewBox 0 0 60 28 */
const SIGNATURES = [
  {
    role: '담당',
    stroke: 'M9 20 C 6 12, 9 3, 15 5 C 20 7, 15 17, 11 18 C 8 19, 12 12, 19 13 C 24 14, 21 20, 25 19 C 29 18, 29 11, 33 12 C 36 13, 34 19, 38 18 C 41 17, 42 13, 45 14',
    underline: 'M8 24 C 22 21, 40 21, 55 17',
  },
  {
    role: '검토',
    stroke: 'M8 7 L 20 6 M 14 6 C 13 12, 10 17, 7 20 M 15 12 C 18 16, 20 19, 23 19 C 27 19, 27 11, 31 11 C 35 11, 33 19, 37 19 C 41 19, 40 9, 46 9 C 50 9, 47 17, 52 15',
    underline: 'M12 24 C 26 23, 42 22, 54 20',
  },
  {
    role: '승인',
    stroke: 'M8 19 L 13 5 L 18 18 M 10 13 L 17 12 M 21 6 C 21 11, 21 15, 22 19 C 25 13, 30 10, 31 15 C 32 19, 35 18, 37 14 C 39 10, 43 10, 43 15 C 43 19, 48 18, 52 13',
    underline: 'M6 24 C 20 22, 36 24, 54 19',
  },
]
/** 볼펜 잉크색 — 실제 볼펜에 가까운 남색(사이트 강조 파랑 pen보다 어둡다). 서명 획에만 쓴다 */
const BALLPOINT = '#1A2B6E'

export default function HeroSection({ content, noBottomRule = false }: Props) {
  const c: Required<HeroContent> = {
    ...defaults,
    ...Object.fromEntries(
      Object.entries(content ?? {}).filter(([, v]) => v != null && v !== '')
    ),
  }

  // 문서번호 — 시행일 기반 (force-dynamic 페이지라 요청 시점 날짜)
  const now = new Date()
  const yyyy = now.getFullYear()
  const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const docDate = `${yyyy}. ${now.getMonth() + 1}. ${now.getDate()}.`
  // 서명 아래 결재 날짜(MM.DD) — 시행일자와 같은 날
  const signDate = `${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`

  return (
    <section id="hero" className={noBottomRule ? '' : 'border-b border-rule'}>
      {/* 휴대폰(sm 미만)만 여백 다섯 곳을 줄여 첫 버튼을 48px 올린다 — 버튼이 화면 아래 끝에 걸리던 문제(2026-12-14 수정계획 2-2).
          pt-6·mb-8·mb-3·mt-4·mt-6이 그 다섯 곳이고, sm 이상은 예전 값 그대로라 PC는 바뀌지 않는다 */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 sm:pt-12 pb-16 sm:pb-24 flex flex-col items-center text-center">

        {/* 문서 정보 + 결재란 — 중앙 배치 (2026-12-10 승인 시안 A안 : 정돈된 손서명) */}
        <div className="flex flex-col items-center gap-3.5 mb-8 sm:mb-14 animate-fade-up">
          {/* 문서번호·시행일자 — 본문 글씨, 숫자 폭 고정, 가는 세로선으로 구분 */}
          <dl className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 font-sans text-[13px] tabular-nums">
            <div className="flex items-center gap-2">
              <dt className="font-semibold tracking-[0.06em] text-ink-soft">문서번호</dt>
              <dd className="text-ink">코어젠트-{yyyy}-제{mmdd}호</dd>
            </div>
            <span className="h-3 w-px bg-rule" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <dt className="font-semibold tracking-[0.06em] text-ink-soft">시행일자</dt>
              <dd className="text-ink">{docDate}</dd>
            </div>
          </dl>

          {/* 결재란 — 바깥 테두리만 진하게, 안쪽 칸 선은 옅게. 로드 후 순서대로 서명·날짜가 들어간다 */}
          <div className="flex border border-ink bg-paper-raised shadow-[0_1px_0_rgba(35,39,46,0.04)]" aria-hidden="true">
            <div className="flex w-[26px] items-center justify-center border-r border-ink bg-paper-shade font-sans text-[11px] font-semibold text-ink [writing-mode:vertical-rl] tracking-[0.35em]">
              결재
            </div>
            {SIGNATURES.map((sig, i) => {
              const delay = 0.9 + i * 0.4
              return (
                <div key={sig.role} className={`flex w-[74px] flex-col ${i > 0 ? 'border-l border-ink/40' : ''}`}>
                  <div className="border-b border-ink/40 pt-[3px] pb-[2px] text-center font-sans text-[11px] font-medium tracking-[0.14em] [text-indent:0.14em] text-ink-soft">
                    {sig.role}
                  </div>
                  <div className="flex h-[54px] flex-col items-center justify-center gap-px">
                    <svg viewBox="0 0 60 28" className="h-[27px] w-[58px] overflow-visible">
                      <path
                        d={sig.stroke}
                        fill="none" stroke={BALLPOINT} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round"
                        style={{
                          strokeDasharray: 220,
                          strokeDashoffset: 220,
                          animation: `draw-stroke 0.55s cubic-bezier(0.45, 0.05, 0.35, 1) ${delay}s forwards`,
                        }}
                      />
                      <path
                        d={sig.underline}
                        fill="none" stroke={BALLPOINT} strokeWidth="1.1" strokeLinecap="round"
                        style={{
                          strokeDasharray: 60,
                          strokeDashoffset: 60,
                          animation: `draw-stroke 0.2s ease-out ${delay + 0.5}s forwards`,
                        }}
                      />
                    </svg>
                    <span
                      className="font-sans text-[9.5px] leading-none text-ink-faint tabular-nums opacity-0"
                      style={{ animation: `fade-in 0.3s ease-out ${delay + 0.35}s forwards` }}
                    >
                      {signDate}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* 제목 서식 — 중앙 정렬 */}
        <div className="flex flex-col items-center animate-fade-up" style={{ animationDelay: '0.1s' }}>
          {/* 제품 소개 한 줄 — 14px는 너무 작다는 대표님 지적(2026-12-10)으로 휴대폰 16px·PC 18px(본문 설명과 같은 크기) */}
          <p className="mb-3 sm:mb-4 font-sans text-base sm:text-lg font-semibold text-pen break-keep">{c.badge}</p>
          <FieldLabel>제목</FieldLabel>
          {/* 밑줄 간격은 글자 크기에 비례(0.22em) — 고정 8px일 때 PC 큰 글씨에서 획이 밑줄에 닿았다.
              1024px 미만에선 둘째 줄이 다시 꺾여 밑줄이 아랫줄 글자에 붙으므로 줄 간격도 넓힌다. */}
          <h1 className="font-serif font-black text-4xl sm:text-6xl lg:text-7xl leading-[1.3] lg:leading-[1.18] tracking-tight text-ink break-keep">
            {c.headline1}
            <br />
            <span className="underline decoration-pen/80 decoration-4 sm:decoration-[6px] underline-offset-[0.22em]">
              {c.headline2}
            </span>
          </h1>
          <p className="mt-4 sm:mt-6 max-w-2xl text-base sm:text-lg leading-relaxed text-ink-soft break-keep whitespace-pre-line">
            {c.subtext}
          </p>
        </div>

        {/* CTA */}
        <div className="mt-6 sm:mt-9 flex flex-col sm:flex-row justify-center gap-3 animate-fade-up" style={{ animationDelay: '0.2s' }}>
          <Button href={c.cta1_href ?? '#'} size="lg">{c.cta1_text}</Button>
          <Button href={c.cta2_href ?? '#'} variant="outline" size="lg">{c.cta2_text}</Button>
        </div>

        {/* 신뢰 요소 */}
        <div className="mt-8 flex flex-wrap justify-center gap-2.5 animate-fade-up" style={{ animationDelay: '0.28s' }}>
          {['계산은 코드가', '자료는 내 PC에', '한글·PDF 바로 출력', '조달청 등록 제품'].map((item) => (
            <span
              key={item}
              // 13px는 작다는 대표님 지적(2026-12-10) — 휴대폰 14px·PC 16px, 여백·점도 비례해 키움
              className="inline-flex items-center gap-2 rounded border border-rule bg-paper-shade px-3.5 py-1.5 font-sans text-sm sm:text-base text-ink-soft"
            >
              <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-pen shrink-0" />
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
