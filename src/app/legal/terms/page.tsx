/**
 * @파일: app/legal/terms/page.tsx
 * @설명: 이용약관(지금 적용되는 글). 본문은 TermsDoc.tsx에 있다.
 *        개정 공지와 시행일은 lib/terms-revision.ts 한 곳에서 정한다. 시행일이 되면 저절로 새 글로 바뀐다.
 *        종전 약관 : /legal/terms/2026-05-18, (개정 시행 뒤) /legal/terms/2026-12-16
 */

import type { Metadata } from 'next'
import { buildPageMetadata } from '@/lib/seo'
import { termsRevision } from '@/lib/terms-revision'
import TermsDoc, { TermsNotice } from './TermsDoc'

export const metadata: Metadata = buildPageMetadata({
  path: '/legal/terms',
  title: '이용약관',
  description: '코어젠트(CoreZent) 소프트웨어 구매·이용에 관한 회원과 회사의 권리와 의무를 안내합니다.',
})

/**
 * @함수명: TermsPage
 * @설명: 지금 적용되는 이용약관을 그립니다. 시행일 전까지는 맨 위에 개정 예고를 붙입니다.
 */
export default function TermsPage() {
  const revision = termsRevision()
  if (revision.inEffect) return <TermsDoc revision={revision} updated={`시행일: ${revision.effectiveLabel}`} />
  return <TermsDoc updated="시행일: 2026년 12월 16일" top={<TermsNotice revision={revision} />} />
}
