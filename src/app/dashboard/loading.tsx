/**
 * @파일: dashboard/loading.tsx
 * @설명: 대시보드 화면을 불러오는 동안 바로 보여 주는 뼈대 — 메뉴를 누르자마자 화면이 바뀌게 한다.
 *        사이드바·머리줄(layout)은 그대로 두고 본문 자리만 바뀐다.
 */

import PageSkeleton from '@/components/common/PageSkeleton'

/** 대시보드 본문 자리 뼈대 */
export default function DashboardLoading() {
  return <PageSkeleton variant="dashboard" />
}
