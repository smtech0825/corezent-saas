/**
 * @파일: app/guide/page.tsx
 * @설명: 지니워크 사용 설명서 웹 페이지(/guide) — 대표님 원고를 글 그대로 옮긴 한 페이지 설명서.
 *        원고와 그림은 DB(guide_docs, 마이그레이션 076)·guide 보관함에 있고, 관리자 → 사용 설명서에서 올리거나 고친다.
 *        원고 해석은 lib/guide-manuscript.ts, 읽기·정제는 lib/guide-doc.ts. 블록 그리기는 GuideBlockView(관리자 미리보기와 공용).
 *        왼쪽 목차·검색(GuideNav), 그림 크게 보기(GuideLightbox), 절마다 주소(#1-3, #6-8-4).
 *        공통 머리·꼬리(Navbar·Footer)가 설정을 읽으므로 다른 공개 페이지처럼 60초 캐시로 그린다(관리자 저장 때는 바로 새로 그림).
 *        「사용설명서.pdf」는 중계 주소(/manual)를 그대로 쓴다.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Download } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { buildPageMetadata } from '@/lib/seo'
import { getLatestGuideDoc, renderGuide } from '@/lib/guide-doc'
import GuideNav from './GuideNav'
import GuideLightbox from './GuideLightbox'
import GuideBlockView from './GuideBlockView'
import './guide.css'

export const revalidate = 60

/** 설명 문구의 판 번호는 지금 원고의 「기준 판」을 따른다 */
export async function generateMetadata(): Promise<Metadata> {
  const doc = await getLatestGuideDoc()
  return buildPageMetadata({
    path: '/guide',
    title: '지니워크 사용 설명서',
    description: `지니워크 ${doc?.version ?? ''} 기준 사용 설명서입니다. 설치와 AI 키 준비, 화면, 설정, 기능별 사용법, 자주 묻는 질문을 그림과 함께 안내합니다.`,
  })
}

export default async function GuidePage() {
  const doc = await getLatestGuideDoc()
  if (!doc) notFound()
  const { version, toc, blocks } = renderGuide(doc)

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pb-20 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-x-12">
          <header className="lg:col-start-2 lg:row-start-1 max-w-3xl pt-10 pb-6">
            <h1 className="font-serif font-black text-3xl sm:text-4xl text-ink">지니워크 사용 설명서</h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-base text-ink-soft">
              <span>기준 판 {version}</span>
              <a
                href="/manual"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[44px] rounded-md border border-rule bg-paper-raised px-3.5 text-ink hover:border-pen hover:text-pen transition-colors"
              >
                <Download size={16} aria-hidden />
                사용설명서.pdf
              </a>
            </div>
          </header>

          <GuideNav toc={toc} />

          <article id="guide-article" className="rich-content gd-article lg:col-start-2 lg:row-start-2 max-w-3xl min-w-0 pt-6">
            {blocks.map((b, i) => (
              <GuideBlockView key={i} block={b} />
            ))}
          </article>
        </div>
      </main>
      <Footer />
      <GuideLightbox />
    </div>
  )
}
