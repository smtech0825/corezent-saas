/**
 * @파일: admin/content/guide/edit/page.tsx
 * @설명: 관리자 「사용 설명서」 — 장·절 하나 고치기 화면(?s=조각 순서). 글 고치기·그림 바꾸기·미리보기는 GuideSectionEditor.
 *        조각은 원고를 제목(#·##·###) 줄마다 자른 것(lib/guide-manuscript.ts splitSections).
 */
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { requireAdminPage } from '@/lib/require-admin'
import { getLatestGuideDoc, guideImageUrl } from '@/lib/guide-doc'
import { splitSections, sectionTitle } from '@/lib/guide-manuscript'
import PageContainer from '@/components/common/PageContainer'
import GuideSectionEditor from './GuideSectionEditor'

export const dynamic = 'force-dynamic'
export const metadata = { title: '사용 설명서 고치기' }

export default async function GuideEditPage({ searchParams }: { searchParams: Promise<{ s?: string; saved?: string }> }) {
  await requireAdminPage()
  const { s, saved } = await searchParams
  const doc = await getLatestGuideDoc()
  const sections = doc ? splitSections(doc.manuscript) : []
  const index = Number(s)
  const section = Number.isInteger(index) ? sections[index] : undefined

  return (
    <PageContainer variant="admin" className="space-y-5">
      <Link href="/admin/content/guide" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> 사용 설명서 목록
      </Link>
      {!doc || section === undefined ? (
        <p className="text-sm text-ink-soft">고칠 곳을 찾지 못했습니다. 목록에서 다시 골라 주세요.</p>
      ) : (
        <>
          <h1 className="text-2xl font-bold font-serif text-ink">{sectionTitle(section)}</h1>
          {saved && <p className="text-sm text-ok" role="status">저장했습니다. 사이트 설명서에 바로 나옵니다.</p>}
          <GuideSectionEditor
            key={doc.id}
            baseId={doc.id}
            index={index}
            original={section}
            images={doc.images}
            urls={Object.fromEntries(Object.entries(doc.images).map(([n, img]) => [n, guideImageUrl(img.path)]))}
          />
        </>
      )}
    </PageContainer>
  )
}
