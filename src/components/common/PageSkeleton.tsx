/**
 * @컴포넌트: PageSkeleton
 * @설명: 콘솔(관리자·대시보드) 화면을 불러오는 동안 보여 주는 뼈대 화면.
 *        메뉴를 누르면 이 뼈대가 바로 그려지고 서버가 내용을 다 만들면 진짜 화면으로 바뀐다
 *        (loading.tsx 전용). 폭·여백은 PageContainer와 같아서 바뀔 때 제목 위치가 흔들리지 않는다.
 */

import PageContainer, { type PageContainerVariant } from './PageContainer'

/**
 * @함수명: PageSkeleton
 * @설명: 제목 줄·설명 줄·내용 상자 모양의 회색 뼈대를 그린다(깜빡임 애니메이션).
 * @매개변수: variant - 영역 그룹(PageContainer와 같은 값)
 * @반환값: 뼈대 화면
 */
export default function PageSkeleton({ variant }: { variant: PageContainerVariant }) {
  return (
    <PageContainer variant={variant} className="space-y-6">
      <div role="status" aria-live="polite" className="animate-pulse space-y-6">
        <span className="sr-only">불러오는 중…</span>
        <div className="space-y-2">
          <div className="h-8 w-48 rounded-md bg-paper-shade" />
          <div className="h-4 w-72 max-w-full rounded-md bg-paper-shade" />
        </div>
        <div className="h-64 rounded-card border border-rule bg-paper-shade/60" />
      </div>
    </PageContainer>
  )
}
