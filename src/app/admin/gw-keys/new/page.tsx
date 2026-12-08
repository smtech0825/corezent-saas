/**
 * @파일: admin/gw-keys/new/page.tsx
 * @설명: 개인 라이선스 추가 — 1~100개를 한 번에 만든다(앱 DB license_keys에 바로 들어간다).
 *        실제 처리는 ../actions.ts의 bulkIssueKeys, 화면은 BulkKeyForm.
 */

import Link from 'next/link'
import { requireAdminOrThrow } from '@/lib/require-admin'
import PageContainer from '@/components/common/PageContainer'
import { kstToday } from '../_lib/keyRules'
import BulkKeyForm from './BulkKeyForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: '개인 라이선스 추가' }

/** 개인 라이선스 추가 화면 */
export default async function GwKeysNewPage() {
  await requireAdminOrThrow()

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <Link href="/admin/gw-keys" className="text-xs text-ink-faint hover:text-ink">← 개인 라이선스 목록</Link>
        <h1 className="text-2xl font-bold text-ink font-serif mt-1">개인 라이선스 추가</h1>
        <p className="text-sm text-ink-soft mt-1">
          같은 조건의 키를 1~100개 한 번에 만듭니다. [발급]을 누르면 앱 DB에 바로 들어가 그 키로 인증할 수 있게 됩니다.
        </p>
      </div>
      <BulkKeyForm today={kstToday()} />
    </PageContainer>
  )
}
