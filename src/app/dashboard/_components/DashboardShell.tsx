'use client'

/**
 * @컴포넌트: DashboardShell
 * @설명: 대시보드 외부 쉘 — 모바일 햄버거, 데스크톱 상단 헤더, ToastProvider
 *        페이퍼(라이트) 테마 · 강조색=볼펜 파랑(accent-pen)
 */

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { Menu } from 'lucide-react'
import DashboardSidebar, { dashboardPageLabel } from './DashboardSidebar'
import { ToastProvider } from '@/components/common/Toast'
import SkipLink from '@/components/common/SkipLink'

interface Props {
  user: { email: string; name: string; initials: string }
  supportBadge?: number
  isAdmin?: boolean
  children: React.ReactNode
}

export default function DashboardShell({ user, supportBadge = 0, isAdmin = false, children }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const pathname = usePathname()
  // 현재 페이지 이름 — 사이드바 메뉴 정의(단일 출처)에서 가져온다. 메뉴에 없는 화면이면
  // null이라 빈 채로 남는다(이름을 새로 짓지 않고, 화면도 깨지지 않는다).
  const pageLabel = dashboardPageLabel(pathname)

  return (
    <ToastProvider>
      <div className="theme-paper accent-pen bg-paper text-ink min-h-screen flex">
        {/* 본문 바로가기 — 사이드바보다 앞이어야 첫 Tab에 잡힌다 */}
        <SkipLink />
        {/* 데스크톱 사이드바 */}
        <div className="hidden lg:flex lg:flex-col">
          <div className="h-screen sticky top-0">
            <DashboardSidebar user={user} supportBadge={supportBadge} isAdmin={isAdmin} />
          </div>
        </div>

        {/* 모바일 사이드바 오버레이 */}
        {sidebarOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="absolute inset-0 bg-ink/30 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
            />
            <div className="relative z-10 flex flex-col h-full">
              <DashboardSidebar
                user={user}
                supportBadge={supportBadge}
                isAdmin={isAdmin}
                onClose={() => setSidebarOpen(false)}
              />
            </div>
          </div>
        )}

        {/* 메인 콘텐츠 */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* 상단 헤더 — sticky 요소의 backdrop-filter는 스크롤 중 매 프레임 재블러로
           * GPU 스톨(프리징)을 유발하므로 불투명 배경 사용(성능) */}
          <div className="flex items-center justify-between px-5 h-16 border-b border-rule bg-paper sticky top-0 z-10">
            {/* 모바일: 햄버거 + 로고 */}
            <div className="flex items-center gap-3 lg:hidden">
              {/* 터치 영역 44×44px 확보 — 아이콘 20px + 패딩 12px×2 (아이콘 크기는 유지) */}
              <button
                onClick={() => setSidebarOpen(true)}
                title="메뉴 열기"
                aria-label="메뉴 열기"
                className="text-ink-soft hover:text-ink p-3"
              >
                <Menu size={20} />
              </button>
              {/* 휴대폰도 지금 보는 화면 이름을 보여준다(예전엔 늘 '대시보드'로 고정) */}
              <span className="text-ink font-semibold text-sm">{pageLabel}</span>
            </div>

            {/* 데스크톱: 현재 페이지 이름 — 관리자 화면처럼 헤더가 비어 보이지 않게 */}
            <div className="hidden lg:block text-sm font-semibold text-ink">{pageLabel}</div>

            {/* 우측: 예비 공간 */}
            <div />
          </div>

          {/* 페이지 콘텐츠 */}
          <main id="main-content" className="flex-1 overflow-y-auto">
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  )
}
