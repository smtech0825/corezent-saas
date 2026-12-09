/**
 * @파일: admin/settings/page.tsx
 * @설명: 사이트 설정 관리 — 서버 컴포넌트에서 초기 데이터를 fetch해 SettingsClient에 전달
 */

import { createAdminClient } from '@/lib/supabase/admin'
import SettingsClient from './SettingsClient'
import ReindexPanel from './ReindexPanel'
import PageContainer from '@/components/common/PageContainer'
import { requireAdminPage } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'

export const metadata = { title: '시스템 설정' }

export default async function SettingsPage() {
  await requireAdminPage()
  const adminClient = createAdminClient()

  const { data: rows } = await adminClient
    .from('front_settings')
    .select('key, value')

  const initial = Object.fromEntries((rows ?? []).map((r) => [r.key, r.value ?? '']))

  return (
    <PageContainer variant="admin" className="space-y-6">
      <SettingsClient initial={initial} />
      {/* 검색엔진 색인 재요청 도구 (SEO) */}
      <div className="pb-8">
        <ReindexPanel />
      </div>
    </PageContainer>
  )
}
