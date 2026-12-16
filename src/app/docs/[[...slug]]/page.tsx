/**
 * @파일: app/docs/[[...slug]]/page.tsx
 * @설명: 웹 사용 설명서 쪽. 관리자 「사용 설명서」에서 쓴 쪽(manual_pages, 보이기만)을 주소(slug)로 찾아 그린다.
 *        주소가 없으면(/docs) 첫 화면(장별 차례). 숨긴 쪽·없는 주소는 404.
 *        예전 파일 기반 /docs의 주소(api-keys·api-keys/claude·api-keys/gemini)는 같은 주소로 옮겨 그대로 열린다.
 *        화면은 처음 열 때 만들어 저장하고, 관리자 저장 때마다 새로 만든다(revalidatePath) — 5분은 안전망.
 */
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/page'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import PageBreadcrumb from '@/components/common/PageBreadcrumb'
import { youtubeId, YT_IFRAME_ALLOW } from '@/lib/rich-html'
import { getVisibleManualPages, renderManualBody, manualUrl, MANUAL_HOME_TITLE } from '@/lib/manual-pages'
import ManualIndex, { MANUAL_HOME_DESCRIPTION } from '../_components/ManualIndex'

export const revalidate = 300

type DocsPageProps = { params: Promise<{ slug?: string[] }> }

/**
 * @함수명: findPage
 * @설명: 주소 조각으로 보이는 쪽을 찾습니다(없으면 null).
 */
async function findPage(slug: string[]) {
  const key = slug.map((s) => decodeURIComponent(s)).join('/')
  return (await getVisibleManualPages()).find((p) => p.slug === key) ?? null
}

/**
 * @함수명: Page
 * @설명: 첫 화면 또는 쪽 하나를 그립니다. 쪽 맨 위에는 동영상(넣었을 때만), 그 아래 본문.
 * @매개변수: props.params - 경로 slug 세그먼트(Promise)
 */
export default async function Page(props: DocsPageProps) {
  const { slug } = await props.params
  if (!slug?.length) return <ManualIndex pages={await getVisibleManualPages()} />

  const page = await findPage(slug)
  if (!page) notFound()
  const { html, toc } = renderManualBody(page.body)
  const vid = page.video_url ? youtubeId(page.video_url) : null

  return (
    <DocsPage toc={toc}>
      <PageBreadcrumb trail={[{ name: '사용 설명서', path: '/docs' }, { name: page.title, path: manualUrl(page.slug) }]} />
      <DocsTitle>{page.title}</DocsTitle>
      {page.description && <DocsDescription>{page.description}</DocsDescription>}
      {vid && (
        // 보통 유튜브 재생기 — 자동 재생 없음·소리 있음·멈추고 넘기기 가능(대표님 승인 2026-12-15)
        <div className="relative w-full aspect-video rounded-md overflow-hidden border border-rule mb-6">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${vid}?rel=0`}
            title={`${page.title} 동영상`}
            allow={YT_IFRAME_ALLOW}
            allowFullScreen
            loading="lazy"
            className="absolute inset-0 w-full h-full border-0"
          />
        </div>
      )}
      <DocsBody>
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </DocsBody>
    </DocsPage>
  )
}

/**
 * @함수명: generateStaticParams
 * @설명: 미리 만들어 두는 쪽 없음 — 처음 열 때 만들어 저장한다(빌드가 DB에 기대지 않게).
 */
export function generateStaticParams() {
  return []
}

/**
 * @함수명: generateMetadata
 * @설명: 쪽별 title·description·정식 주소.
 * @매개변수: props.params - 경로 slug 세그먼트(Promise)
 */
export async function generateMetadata(props: DocsPageProps): Promise<Metadata> {
  const { slug } = await props.params
  const page = slug?.length ? await findPage(slug) : null
  if (slug?.length && !page) notFound()

  const title = page?.title ?? MANUAL_HOME_TITLE
  const description = page ? page.description || undefined : MANUAL_HOME_DESCRIPTION
  // canonical — 물음표가 붙은 주소(추적 파라미터 등)가 각각 다른 문서로 취급되지 않게
  const url = `${SITE_URL}${page ? manualUrl(page.slug) : '/docs'}`

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article' },
    // 2026-12-16 대표님 : 공개 설명서는 /guide만. /docs는 관리자 화면에서만 열므로 검색엔진에 싣지 않는다
    robots: { index: false, follow: false },
  }
}
