/**
 * @파일: admin/gw-orgs/new/page.tsx
 * @설명: 기관 라이선스 여러 곳 발급 — 같은 계약 조건으로 기관 1~100곳에 한 번에 발급한다.
 *        실제 처리는 ../actions.ts의 bulkIssueOrgs, 화면은 BulkOrgForm.
 *        기관 한 곳을 SQL까지 확인하며 발급하는 기존 화면(/admin/org-license)은 그대로 있다.
 */

import Link from 'next/link'
import { requireAdminOrThrow } from '@/lib/require-admin'
import PageContainer from '@/components/common/PageContainer'
import BulkOrgForm from './BulkOrgForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: '기관 라이선스 여러 곳 발급' }

/** 기관 라이선스 여러 곳 발급 화면 */
export default async function GwOrgsNewPage() {
  await requireAdminOrThrow()

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <Link href="/admin/gw-orgs" className="text-xs text-ink-faint hover:text-ink">← 기관 라이선스 목록</Link>
        <h1 className="text-2xl font-bold text-ink font-serif mt-1">기관 라이선스 여러 곳 발급</h1>
        <p className="text-sm text-ink-soft mt-1">
          같은 계약 조건으로 기관 1~100곳에 한 번에 발급합니다. 키는 기관마다 자동으로 만들어집니다.
          사업자번호·담당자·AI 워크스페이스처럼 기관마다 다른 값은 발급한 뒤 목록에서 줄을 눌러 넣습니다.
        </p>
      </div>
      <BulkOrgForm />
    </PageContainer>
  )
}
