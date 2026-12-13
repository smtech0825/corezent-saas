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
      title: '지니워크 사용 설명서',
      url: '/docs',
    },
    // 왼쪽 목록 맨 위 — 전체 설명서 파일(/manual 중계)을 새 창으로. 외부 표시 아이콘은 Fumadocs가 붙인다.
    // 쪽수·파일 형식은 관리자가 파일을 바꾸면 달라지므로 이름에 넣지 않는다
    links: [{ text: '사용 설명서 전체 보기', url: '/manual', external: true }],
    // 사이트가 라이트 전용이라 다크 모드를 꺼 두었는데(레이아웃의 theme.enabled=false)
    // 해/달 버튼만 남아 눌러도 아무 일이 없었다. 버튼 자체를 없앤다.
    themeSwitch: { enabled: false },
  }
}
