/**
 * @파일: admin/content/sections/page.tsx
 * @설명: 랜딩 페이지 섹션 가시성/순서 관리 — 초기 데이터 fetch 후 SectionsManager에 전달
 *        실제 DB 업데이트는 SectionsManager가 API 라우트를 통해 처리
 */

import { createAdminClient } from '@/lib/supabase/admin'
import SectionsManager from './SectionsManager'
import PageContainer from '@/components/common/PageContainer'
import SaveAndViewButton from '@/app/admin/content/_components/SaveAndViewButton'
import { requireAdminPage } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'

export const metadata = { title: '홈 구역 순서·보이기' }

// 기본 섹션 목록 — label은 코드 값을 정본으로 사용 (DB 값 무시)
const defaultSections = [
  // 이름표는 왼쪽 메뉴와 같은 한국어(2026-12-14 수정계획 5-10) — DB label 칸에도 그대로 저장되지만 공개 홈은 label을 읽지 않는다
  { name: 'hero',         label: '홈 맨 위',      is_visible: true, order_index: 0 },
  // 홈 첫 화면 아래 「믿을 근거」 띠(2026-12-14 수정계획 2-11) — 끄면 배포 없이 사라진다
  { name: 'trust',        label: '믿을 근거 띠',  is_visible: true, order_index: 0 },
  { name: 'product',      label: '제품',       is_visible: true, order_index: 1 },
  { name: 'how_it_works', label: '이용 방법',  is_visible: true, order_index: 2 },
  { name: 'features',     label: '특징',      is_visible: true, order_index: 3 },
  { name: 'pricing',      label: '요금',       is_visible: true, order_index: 4 },
  { name: 'testimonials', label: '고객 후기',  is_visible: true, order_index: 5 },
  { name: 'faq',          label: '자주 묻는 질문',           is_visible: true, order_index: 6 },
  { name: 'cta',          label: '마지막 권유',           is_visible: true, order_index: 7 },
]

export default async function SectionsPage() {
  await requireAdminPage()
  const adminClient = createAdminClient()

  // label은 DB 값 대신 코드의 defaultSections를 정본으로 사용 (구 한글 레이블 방지)
  const { data: dbSections } = await adminClient
    .from('front_sections')
    .select('name, is_visible, order_index')
    .order('order_index')

  const dbMap = new Map((dbSections ?? []).map((s) => [s.name, s]))
  const sections = defaultSections
    .map((def) => {
      const db = dbMap.get(def.name)
      return {
        ...def,                                                  // label은 코드 값 사용
        is_visible:  db ? db.is_visible  : def.is_visible,      // DB 가시성 우선
        order_index: db ? db.order_index : def.order_index,     // DB 순서 우선
      }
    })
    .sort((a, b) => a.order_index - b.order_index)

  return (
    <PageContainer variant="admin-form" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink font-serif">홈 구역 순서·보이기</h1>
          <p className="text-sm text-ink-soft mt-1">
            홈에 나오는 구역의 순서와 보이기를 정합니다.
          </p>
        </div>
        {/* 항목별 저장이 즉시 반영되는 화면 — 저장할 폼이 없어 바로 새 탭으로 연다 */}
        <SaveAndViewButton url="/" />
      </div>

      <div className="border border-rule bg-paper rounded-card p-4">
        <p className="text-xs text-ink-faint mb-4 px-1">
          왼쪽 손잡이를 끌어 순서를 바꾸세요. 바꾸면 바로 홈에 반영됩니다.
        </p>
        <SectionsManager sections={sections} />
      </div>
    </PageContainer>
  )
}
