'use client'

/**
 * @컴포넌트: FAQSection
 * @설명: FAQ 아코디언 (페이퍼 테마) — DB front_faqs 데이터 렌더링.
 *        searchable=true(/faq 화면)이면 목록 위에 검색칸을 둔다 — 질문과 답에서 찾고, 찾은 것만 보여 준다.
 *        답은 펼쳐야 화면에 생겨서 Ctrl+F로는 못 찾기 때문이다. 홈 섹션은 검색칸 없이 그대로.
 */

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Search } from 'lucide-react'
import Container from '@/components/ui/Container'
import { SectionHeader } from '@/components/ui/Section'

export interface DbFaq {
  id: string
  question: string
  /** 서버에서 renderRichHtml로 정제된 안전 HTML(클라이언트는 sanitize 불가하므로 서버가 준비) */
  answerHtml: string
  /** 검색용 답 평문(서버에서 richToPlainText) — 검색칸을 쓰는 화면만 넘긴다. 없으면 질문에서만 찾는다 */
  answerText?: string
}

interface Props {
  faqs: DbFaq[]
  /** 독립 /faq 페이지처럼 이 섹션이 페이지 주제목을 담당할 때 'h1' 전달, 홈 섹션 내 삽입 시 기본 h2 */
  headingLevel?: 'h1' | 'h2'
  /** true면 목록 위에 검색칸을 둔다(/faq 화면). 기본 false — 홈 섹션은 그대로 */
  searchable?: boolean
  /** 주면 목록 아래에 「질문 전체 보기」 링크를 둔다(요금 화면처럼 일부 질문만 보일 때 — 2026-12-14 수정계획 2-12) */
  moreHref?: string
}

/**
 * @함수명: matchesQuery
 * @설명: 질문·답에 검색어의 모든 낱말이 들어 있는지 봅니다. 띄어쓰기·대소문자·기호는 무시합니다
 *        (「PC변경」과 「pc 변경」이 같은 결과, 「한글」로 「한/글」도 찾음).
 * @매개변수: faq - 질문 항목, terms - toSearchTerms로 만든 검색 낱말들
 * @반환값: 모든 낱말이 들어 있으면 true
 */
function matchesQuery(faq: DbFaq, terms: string[]): boolean {
  const haystack = normalize(`${faq.question} ${faq.answerText ?? ''}`)
  return terms.every((t) => haystack.includes(t))
}

/**
 * @함수명: normalize
 * @설명: 글자와 숫자만 남기고 소문자로 바꿉니다(띄어쓰기·기호 제거).
 * @매개변수: text - 원래 글
 * @반환값: 비교용 글
 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

/**
 * @함수명: toSearchTerms
 * @설명: 검색칸 입력을 띄어쓰기로 나눠 비교용 낱말 목록으로 만듭니다. 기호만 친 낱말은 버립니다.
 * @매개변수: query - 검색칸 입력
 * @반환값: 낱말 목록(비었으면 검색하지 않는 상태)
 */
function toSearchTerms(query: string): string[] {
  return query.split(/\s+/).map(normalize).filter(Boolean)
}

export default function FAQSection({ faqs, headingLevel = 'h2', searchable = false, moreHref }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  if (!faqs || faqs.length === 0) return null

  const terms = toSearchTerms(query)
  const shown = terms.length > 0 ? faqs.filter((f) => matchesQuery(f, terms)) : faqs

  // headingLevel='h1' = 이 섹션이 곧 페이지(/faq). 머리말 바로 아래라 윗선은 긋지 않는다
  // (홈처럼 섹션 사이에 낄 때만 위아래 구분선이 의미가 있다)
  const standalone = headingLevel === 'h1'

  return (
    <section
      id="faq"
      className={`py-16 sm:py-24 bg-paper-shade/60 border-rule ${standalone ? 'border-b' : 'border-y'}`}
    >
      <Container width="text">
        <SectionHeader label="FAQ" title="자주 묻는 질문" align="center" headingLevel={headingLevel} />

        {searchable && (
          <div className="mb-6">
            <label htmlFor="faq-search" className="sr-only">자주 묻는 질문 검색</label>
            <div className="relative">
              <Search size={18} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input
                id="faq-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="궁금한 내용을 입력하세요"
                autoComplete="off"
                className="w-full rounded-md border border-rule bg-paper-raised py-3 pl-11 pr-4 text-base text-ink placeholder:text-ink-faint transition-colors focus:border-pen focus:ring-2 focus:ring-pen/15 focus:outline-none"
              />
            </div>
            {/* 찾은 개수 — 검색할 때만 보인다. 화면낭독기에는 결과가 바뀔 때마다 읽힌다
                (결과 0개면 아래 안내 상자가 보이므로 여기서는 화면낭독기에만 읽힌다) */}
            <p aria-live="polite" className={terms.length > 0 && shown.length > 0 ? 'mt-2 text-sm text-ink-faint' : 'sr-only'}>
              {terms.length === 0 ? '' : shown.length > 0 ? `질문 ${shown.length}개를 찾았습니다.` : '찾는 내용이 없습니다.'}
            </p>
          </div>
        )}

        {shown.length === 0 ? (
          <div className="border-y border-rule py-10 text-center">
            <p className="text-ink-soft">찾는 내용이 없습니다.</p>
            <p className="mt-2 text-sm text-ink-faint">
              다른 낱말로 찾아보시거나{' '}
              <Link href="/contact" className="font-semibold text-pen underline underline-offset-2 hover:text-pen-dark">
                문의하기
              </Link>
              로 물어봐 주세요.
            </p>
          </div>
        ) : (
          <div className="border-t border-rule">
            {shown.map((faq) => {
              const isOpen = openId === faq.id
              return (
                <div key={faq.id} className="border-b border-rule">
                  <button
                    onClick={() => setOpenId(isOpen ? null : faq.id)}
                    className="w-full flex items-center justify-between py-5 text-left gap-4"
                    aria-expanded={isOpen}
                  >
                    <span className="font-serif text-base font-bold text-ink break-keep">{faq.question}</span>
                    <ChevronDown
                      size={18}
                      className={`text-ink-faint shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-pen' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-5 pr-8">
                      {/* 답변은 서버에서 정제된 리치 HTML — 단락/서식·정렬 반영(.rich-content 스코프 스타일) */}
                      <div
                        className="rich-content break-keep"
                        dangerouslySetInnerHTML={{ __html: faq.answerHtml }}
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {moreHref && (
          <p className="mt-6 text-center text-sm">
            <Link href={moreHref} className="font-semibold text-pen underline underline-offset-2 hover:text-pen-dark">
              질문 전체 보기
            </Link>
          </p>
        )}
      </Container>
    </section>
  )
}
