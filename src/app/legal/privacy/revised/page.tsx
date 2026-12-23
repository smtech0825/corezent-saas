/**
 * @파일: app/legal/privacy/revised/page.tsx
 * @설명: 바뀔 개인정보 처리방침 전체 보기. 공지 전에는 관리자만 미리 보고(오늘 공지한다고 보고 날짜를 계산), 다른 분에게는 없는 화면이다.
 */

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { buildPageMetadata } from '@/lib/seo'
import { requireAdminOrThrow } from '@/lib/require-admin'
import { koreaToday, privacyRevision } from '@/lib/privacy-revision'
import { Note, B } from '../../_components/legal-ui'
import PrivacyDoc, { RevisionNotice } from '../PrivacyDoc'

export const dynamic = 'force-dynamic'

const PAGE_METADATA: Metadata = {
  ...buildPageMetadata({
    path: '/legal/privacy/revised',
    title: '개인정보 처리방침 (시행 예정)',
    description: '코어젠트(CoreZent)의 바뀔 개인정보 처리방침입니다.',
  }),
  robots: { index: false },
}

/** 공지 전에는 제목으로도 드러나지 않게 한다(본문의 notFound는 제목 계산에 영향을 주지 않는다) */
export function generateMetadata(): Metadata {
  return privacyRevision() ? PAGE_METADATA : { title: '페이지를 찾을 수 없습니다', robots: { index: false } }
}

/**
 * @함수명: RevisedPrivacyPage
 * @설명: 시행 예정인 방침을 그립니다. 시행일이 지나면 지금 방침 화면으로 보냅니다.
 */
export default async function RevisedPrivacyPage() {
  const revision = privacyRevision()
  if (revision?.inEffect) redirect('/legal/privacy')
  if (revision) return <PrivacyDoc revision={revision} updated={`시행 예정일: ${revision.effectiveLabel}`} />

  try {
    await requireAdminOrThrow()
  } catch {
    notFound()
  }
  const preview = privacyRevision(koreaToday())!
  return (
    <PrivacyDoc
      revision={preview}
      updated={`시행 예정일: ${preview.effectiveLabel}`}
      top={
        <>
          <Note><B>미리보기</B> : 아직 공지하지 않았습니다. 관리자에게만 보이며, 날짜는 오늘 공지할 때의 날짜입니다. 공지하면 지금 방침 맨 위에 바로 아래의 예고가 붙습니다.</Note>
          <RevisionNotice revision={preview} />
        </>
      }
    />
  )
}
