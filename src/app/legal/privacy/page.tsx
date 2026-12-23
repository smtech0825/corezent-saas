/**
 * @파일: app/legal/privacy/page.tsx
 * @설명: 개인정보 처리방침(지금 적용되는 글). 본문은 PrivacyDoc.tsx에 있다.
 *        개정 공지와 시행일은 lib/privacy-revision.ts 한 곳에서 정한다. 시행일이 되면 저절로 새 글로 바뀐다.
 *        종전 방침 : /legal/privacy/2026-05-18, (개정 시행 뒤) /legal/privacy/2026-12-16
 */

import type { Metadata } from 'next'
import { buildPageMetadata } from '@/lib/seo'
import { privacyRevision } from '@/lib/privacy-revision'
import PrivacyDoc, { RevisionNotice } from './PrivacyDoc'

export const metadata: Metadata = buildPageMetadata({
  path: '/legal/privacy',
  title: '개인정보 처리방침',
  description: '코어젠트(CoreZent)가 어떤 개인정보를 왜 받고, 어디에 얼마 동안 보관하며, 어떻게 파기하는지 안내합니다.',
})

/**
 * @함수명: PrivacyPage
 * @설명: 지금 적용되는 개인정보 처리방침을 그립니다. 공지한 뒤 시행일 전까지는 맨 위에 개정 예고를 붙입니다.
 */
export default function PrivacyPage() {
  const revision = privacyRevision()
  if (revision?.inEffect) return <PrivacyDoc revision={revision} updated={`시행일: ${revision.effectiveLabel}`} />
  return <PrivacyDoc updated="시행일: 2026년 12월 16일" top={revision && <RevisionNotice revision={revision} />} />
}
