/**
 * @파일: lib/layout.shared.tsx
 * @설명: 매뉴얼 Fumadocs 레이아웃(DocsLayout)의 옵션.
 *        왼쪽 목록 맨 위 제목을 누르면 매뉴얼 첫 화면(/docs)으로 간다 — 사이트 홈은 위 메뉴 로고가 맡는다
 *        (2026-12-13 수정계획 3-1 가: 예전에는 '/'라 매뉴얼 첫 화면으로 돌아갈 길이 없었다).
 */
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'

/**
 * @함수명: baseOptions
 * @설명: Fumadocs 레이아웃(DocsLayout 등)에 주입할 기본 네비게이션 옵션을 반환한다.
 * @반환값: BaseLayoutProps — 상단 타이틀·홈 링크
 */
export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: 'CoreZent 매뉴얼',
      url: '/docs',
    },
    // 사이트가 라이트 전용이라 다크 모드를 꺼 두었는데(레이아웃의 theme.enabled=false)
    // 해/달 버튼만 남아 눌러도 아무 일이 없었다. 버튼 자체를 없앤다.
    themeSwitch: { enabled: false },
  }
}
