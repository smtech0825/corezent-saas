/**
 * @파일: app/legal/terms/2026-12-16/page.tsx
 * @설명: 종전(2026-12-16 시행) 이용약관 보관본. 다음 개정이 시행된 뒤에만 열린다. 검색에는 내보내지 않는다.
 */

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { buildPageMetadata } from '@/lib/seo'
import { termsRevision } from '@/lib/terms-revision'
import TermsDoc from '../TermsDoc'

export const dynamic = 'force-dynamic'

const PAGE_METADATA: Metadata = {
  ...buildPageMetadata({
    path: '/legal/terms/2026-12-16',
    title: '이용약관 (종전, 2026년 12월 16일 시행)',
    description: '코어젠트(CoreZent)의 종전 이용약관입니다.',
  }),
  robots: { index: false },
}

/** 시행 전에는 제목으로도 드러나지 않게 한다(본문의 notFound는 제목 계산에 영향을 주지 않는다) */
export function generateMetadata(): Metadata {
  return termsRevision().inEffect ? PAGE_METADATA : { title: '페이지를 찾을 수 없습니다', robots: { index: false } }
}

/**
 * @함수명: TermsPage20261216
 * @설명: 종전 약관을 그립니다. 아직 지금 약관이면 없는 화면으로 둡니다.
 */
export default function TermsPage20261216() {
  const revision = termsRevision()
  if (!revision.inEffect) notFound()
  return <TermsDoc updated={`종전 문서 : 2026년 12월 16일부터 ${revision.effectiveLabel} 전날까지 적용`} />
}
