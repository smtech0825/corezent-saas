/**
 * @파일: app/faq/page.tsx
 * @설명: 공개 FAQ 페이지 — front_faqs 테이블에서 게시된 항목을 불러와 FAQSection으로 렌더링
 */

import type { Metadata } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { renderRichHtml } from '@/lib/sanitize-html'
import { richToPlainText } from '@/lib/rich-html'
import { JsonLd, faqJsonLd } from '@/lib/jsonld'
import { buildPageMetadata } from '@/lib/seo'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import FAQSection from '@/components/sections/FAQSection'

// 매 요청마다 서버가 다시 그리면 한 번에 1.6~2.4초를 쓴다(운영 실측).
// 관리자가 고친 내용이 늦게 보이면 안 되므로 60초로 짧게 잡는다 —
// 1분이면 편집 확인에 지장이 없고, 그 사이 들어온 방문자는 캐시를 받아 즉시 열린다.
// ★ 제휴 코드가 박히는 화면(홈·상품 상세)은 캐시하면 수수료가 잘못 붙어 제외했다.
export const revalidate = 60

export const metadata: Metadata = buildPageMetadata({
  path: '/faq',
  title: 'FAQ',
  description: 'CoreZent 소프트웨어와 구매에 대해 자주 묻는 질문.',
})

export default async function FaqPage() {
  const adminClient = createAdminClient()

  const { data: faqs } = await adminClient
    .from('front_faqs')
    .select('id, question, answer')
    .eq('is_published', true)
    .order('order_index')

  // 답변(HTML/레거시 평문)을 서버에서 안전 HTML로 정제해 클라이언트 FAQSection에 전달
  const faqItems = (faqs ?? []).map((f) => ({
    id: f.id,
    question: f.question,
    answerHtml: renderRichHtml(f.answer),
    answerText: richToPlainText(f.answer), // 검색칸이 답 내용에서도 찾도록
  }))

  // 검색엔진용 FAQ 구조화 데이터 — 답변은 원본(HTML/평문)을 평문화해 넣는다.
  const faqSchema = faqJsonLd(
    (faqs ?? []).map((f) => ({ question: f.question, answer: richToPlainText(f.answer) })),
  )

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      {faqSchema && <JsonLd data={faqSchema} />}
      <Navbar />

      {/* 위쪽 여백을 따로 주지 않는다 — FAQ 섹션이 이미 py-16 sm:py-24를 갖고 있어,
          여백을 겹쳐 주면 머리말 아래에 빈 띠가 생기고 섹션 윗선만 덩그러니 그어진다 */}
      <main className="flex-1">
        {faqItems.length > 0 ? (
          <FAQSection faqs={faqItems} headingLevel="h1" searchable />
        ) : (
          <div className="flex items-center justify-center py-40">
            <p className="text-ink-faint text-sm">아직 등록된 FAQ가 없습니다.</p>
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
