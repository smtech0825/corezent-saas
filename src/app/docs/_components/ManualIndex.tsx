/**
 * @컴포넌트: ManualIndex
 * @설명: 사용 설명서 첫 화면(/docs) — 장별 차례(보이는 쪽만, 관리자 순서대로).
 *        예전 파일 첫 화면(content/docs/index.mdx)의 구성 그대로: 전체 설명서(PDF) 상자 → 차례 → 찾는 법·문의 안내.
 */
import Link from 'next/link'
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/page'
import { Card } from 'fumadocs-ui/components/card'
import { Callout } from 'fumadocs-ui/components/callout'
import { MANUAL_CHAPTERS } from '@/lib/manual-chapters'
import { manualUrl, MANUAL_HOME_TITLE, type ManualPage } from '@/lib/manual-pages'

export const MANUAL_HOME_DESCRIPTION = '지니워크를 처음 쓰는 분도 막힘없이 따라올 수 있도록 준비물과 설정 방법을 한곳에 모았습니다.'

export default function ManualIndex({ pages }: { pages: ManualPage[] }) {
  const chapters = MANUAL_CHAPTERS
    .map((ch) => ({ ...ch, pages: pages.filter((p) => p.chapter === ch.key) }))
    .filter((ch) => ch.pages.length > 0)

  return (
    <DocsPage toc={chapters.map((ch) => ({ title: ch.title, url: `#c-${ch.key}`, depth: 2 }))}>
      <DocsTitle>{MANUAL_HOME_TITLE}</DocsTitle>
      <DocsDescription>{MANUAL_HOME_DESCRIPTION}</DocsDescription>
      <DocsBody>
        <Card title="사용 설명서 전체 보기" description="지니워크 전체 사용법을 새 창으로 엽니다." href="/manual" external className="rounded-lg" />
        {chapters.map((ch) => (
          <section key={ch.key}>
            <h2 id={`c-${ch.key}`}>{ch.title}</h2>
            <ul>
              {ch.pages.map((p) => (
                <li key={p.id}>
                  <Link href={manualUrl(p.slug)}><strong>{p.title}</strong></Link>
                  {p.description && <>: {p.description}</>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Callout type="info">
          목록에서 원하는 글을 고르거나, 검색창에 낱말(예: &quot;발급&quot;, &quot;API 키&quot;)을 넣어 바로 찾을 수 있습니다.
        </Callout>
        <p>궁금한 점이 있으면 언제든 <Link href="/contact">문의하기</Link> 페이지를 이용해 주세요.</p>
      </DocsBody>
    </DocsPage>
  )
}
