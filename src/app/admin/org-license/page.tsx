/**
 * @파일: admin/org-license/page.tsx
 * @설명: 기관 라이선스 발급 — 계좌이체(수기 계약) 기관 1곳 발급 화면.
 *        관리자 확인은 admin 레이아웃(role=admin)이 담당한다(다른 관리자 화면과 동일).
 *        기본 흐름은 「바로 발급」(서버 액션이 지니워크 라이선스 DB에 등록, actions.ts의 관리자 확인).
 *        SQL 복사 방식은 맨 아래 고급 접기에 남겨 둔 비상용이다(수정계획 5-5, 2026-12-13).
 */

import PageContainer from '@/components/common/PageContainer'
import OrgIssueClient from './OrgIssueClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '기관 라이선스 발급',
}

export default function OrgLicensePage() {
  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold font-serif text-ink">기관 라이선스 발급</h1>
        <p className="text-sm text-ink-soft mt-1">
          칸을 채우고 검산·미리보기를 확인한 뒤 바로 발급합니다
        </p>
      </div>
      <OrgIssueClient />
    </PageContainer>
  )
}
