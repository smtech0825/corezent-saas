/**
 * @파일: admin/content/manual/page.tsx
 * @설명: 관리자 「사용 설명서」 목록 — 장별로 쪽을 보여 주고, 보임/숨김·순서·삭제를 한다(manual_pages, 마이그레이션 073).
 *        쪽 글·그림·동영상은 「수정」(./[id])에서. 장 목록과 순서는 lib/manual-chapters.ts가 정한다.
 */

import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdminPage } from '@/lib/require-admin'
import { MANUAL_CHAPTERS } from '@/lib/manual-chapters'
import { sortManualPages } from '@/lib/manual-pages'
import PageContainer from '@/components/common/PageContainer'
import SaveAndViewButton from '@/app/admin/content/_components/SaveAndViewButton'
import ManualList, { type ManualRow } from './ManualList'

export const dynamic = 'force-dynamic'
export const metadata = { title: '사용 설명서' }

export default async function ManualAdminPage() {
  await requireAdminPage()
  const { data, error } = await createAdminClient().from('manual_pages')
    .select('id, chapter, slug, title, is_visible, order_index, video_url')
  const rows = sortManualPages((data ?? []) as ManualRow[])

  return (
    <PageContainer variant="admin-form" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif text-ink">사용 설명서</h1>
          <p className="text-sm text-ink-soft mt-1">
            사이트 「사용 설명서」에 나오는 쪽입니다. 「보임」인 쪽만 사이트에 나옵니다. 새 쪽은 숨김으로 만들어지니, 다 쓴 뒤 「보임」으로 바꿔 주세요.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Link
            href="/admin/content/manual/new"
            className="inline-flex items-center gap-1.5 text-sm bg-mark text-white font-semibold px-3 py-2 rounded-lg hover:brightness-95"
          >
            <Plus size={15} /> 새 쪽 추가
          </Link>
          <SaveAndViewButton url="/docs" />
        </div>
      </div>

      {error ? (
        <p className="text-sm text-danger">쪽 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>
      ) : (
        <ManualList rows={rows} chapters={MANUAL_CHAPTERS.map((c) => ({ key: c.key, title: c.title, group: c.group }))} />
      )}
    </PageContainer>
  )
}
