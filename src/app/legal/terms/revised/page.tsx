/**
 * @파일: app/legal/terms/revised/page.tsx
 * @설명: 바뀔 이용약관 전체 보기. 시행일이 되면 지금 약관 화면으로 보낸다. 검색에는 내보내지 않는다.
 */

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { buildPageMetadata } from '@/lib/seo'
import { termsRevision } from '@/lib/terms-revision'
import TermsDoc from '../TermsDoc'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  ...buildPageMetadata({
    path: '/legal/terms/revised',
    title: '이용약관 (시행 예정)',
    description: '코어젠트(CoreZent)의 바뀔 이용약관입니다.',
  }),
  robots: { index: false },
}

/**
 * @함수명: RevisedTermsPage
 * @설명: 시행 예정인 약관을 그립니다.
 */
export default function RevisedTermsPage() {
  const revision = termsRevision()
  if (revision.inEffect) redirect('/legal/terms')
  return <TermsDoc revision={revision} updated={`시행 예정일: ${revision.effectiveLabel}`} />
}
