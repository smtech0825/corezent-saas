/**
 * @파일: app/docs/layout.tsx
 * @설명: /docs(매뉴얼) 세그먼트 레이아웃. 사이트 공통 상단(Navbar)·하단(Footer)을 매뉴얼에도 적용하고,
 *        그 사이에 Fumadocs DocsLayout(사이드바 트리·TOC)을 배치한다.
 *        - 왼쪽 목록은 관리자 「사용 설명서」에서 쓴 쪽(manual_pages, 보이기만)으로 만든다(2026-12-15).
 *        - Fumadocs RootProvider/CSS는 이 세그먼트에만 적용(마케팅/대시보드/관리자 무영향).
 *        - 사이트가 라이트 전용이므로 next-themes(다크모드 토글)는 비활성화한다.
 *        - NavHeightSync가 Navbar 높이를 `--fd-banner-height`로 동기화해 사이드바/TOC가 헤더 아래에 고정된다.
 *        - Fumadocs 안내 문구(Search·On this page 등)는 영어가 기본이라 한국어 문구를 넣는다(KO_TEXT).
 */
import '../fumadocs.css'
import type { ReactNode } from 'react'
import { RootProvider } from 'fumadocs-ui/provider/next'
import { DocsLayout } from 'fumadocs-ui/layouts/docs'
import { getVisibleManualPages, buildManualTree } from '@/lib/manual-pages'
import { baseOptions } from '@/lib/layout.shared'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import NavHeightSync from './_components/NavHeightSync'

/** Fumadocs 안내 문구 한국어 — 기본값이 영어라 「Search」「On this page」가 그대로 나왔다(2026-12-13) */
const KO_TEXT = {
  search: '검색',
  searchNoResult: '검색 결과가 없습니다',
  toc: '이 페이지',
  tocNoHeadings: '제목이 없습니다',
  lastUpdate: '마지막 수정',
  nextPage: '다음 글',
  previousPage: '이전 글',
}

/**
 * @함수명: DocsRootLayout
 * @설명: 매뉴얼 하위 페이지를 사이트 헤더/푸터 + Fumadocs 사이드바로 감싸는 레이아웃.
 * @매개변수: children - 매뉴얼 문서 페이지
 */
export default async function DocsRootLayout({ children }: { children: ReactNode }) {
  const tree = buildManualTree(await getVisibleManualPages())
  return (
    <RootProvider theme={{ enabled: false }} i18n={{ locale: 'ko', translations: KO_TEXT }}>
      <div className="theme-paper bg-paper text-ink">
        {/* 매뉴얼은 자체 상단 띠(문서 바·목차 바)가 이미 두 개라 사이트 머리말까지 고정하면
            폰에서 화면 위쪽을 1/4 넘게 가린다. 머리말은 본문과 함께 올라가게 둔다. */}
        <Navbar sticky={false} />
        <NavHeightSync />
        <DocsLayout tree={tree} {...baseOptions()}>
          {children}
        </DocsLayout>
        <Footer />
      </div>
    </RootProvider>
  )
}
