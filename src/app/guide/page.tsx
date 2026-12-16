/**
 * @파일: app/guide/page.tsx
 * @설명: 지니워크 사용 설명서 웹 페이지(/guide) — 대표님 원고(사용설명서_원고.md)를 글 그대로 옮긴 한 페이지 설명서.
 *        본문·목차·그림 크기는 scripts/build-guide.mjs가 원고에서 만든 guide-data.json을 쓴다(손으로 고치지 말 것 —
 *        원고가 바뀌면 스크립트를 다시 돌린다). 그림은 public/guide/.
 *        왼쪽 목차·검색(GuideNav), 그림 크게 보기(GuideLightbox), 절마다 주소(#1-3, #6-8-4).
 *        공통 머리·꼬리(Navbar·Footer)가 설정을 읽으므로 다른 공개 페이지처럼 60초 캐시로 그린다.
 *        「사용설명서.pdf」는 지금 있는 중계 주소(/manual)를 그대로 쓴다.
 */
import type { Metadata } from 'next'
import Image from 'next/image'
import { Download } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { buildPageMetadata } from '@/lib/seo'
import GuideNav, { type TocItem } from './GuideNav'
import GuideLightbox from './GuideLightbox'
import data from './guide-data.json'
import './guide.css'

export const revalidate = 60

export const metadata: Metadata = buildPageMetadata({
  path: '/guide',
  title: '지니워크 사용 설명서',
  description:
    '지니워크 0.19.4 기준 사용 설명서입니다. 설치와 AI 키 준비, 화면, 설정, 기능별 사용법, 자주 묻는 질문을 그림과 함께 안내합니다.',
})

type Block =
  | { type: 'heading'; level: number; id: string | null; html: string; star: boolean }
  | { type: 'html'; html: string }
  | { type: 'figure'; title: string; images: { src: string; w: number; h: number; zoom: boolean }[]; nums: string[] }

const blocks = data.blocks as unknown as Block[]
const toc = data.toc as unknown as TocItem[]

/**
 * @함수명: GuideBlock
 * @설명: 원고 블록 하나를 그립니다(제목·글·그림).
 * @매개변수: block - 블록
 */
function GuideBlock({ block }: { block: Block }) {
  if (block.type === 'heading') {
    const Tag = (`h${block.level}` as 'h2' | 'h3' | 'h4')
    return (
      <Tag id={block.id ?? undefined}>
        <span className="gd-h-text" dangerouslySetInnerHTML={{ __html: block.html }} />
        {block.star && <span className="gd-badge">★주력</span>}
      </Tag>
    )
  }
  if (block.type === 'html') {
    return <div dangerouslySetInnerHTML={{ __html: block.html }} />
  }
  return (
    <figure className="gd-fig">
      <figcaption className="gd-fig-title">{block.title}</figcaption>
      {block.images.map((img) => (
        <a key={img.src} href={img.src} className="gd-zoom" target="_blank" rel="noopener">
          <Image
            src={img.src}
            width={img.w}
            height={img.h}
            alt={block.title}
            quality={85}
            sizes={`(min-width: 1024px) ${Math.min(img.w, 768)}px, 100vw`}
          />
        </a>
      ))}
      {block.nums.length > 0 && (
        <p className="gd-nums">
          {block.nums.map((n, i) => (
            <span key={i}>{n}</span>
          ))}
        </p>
      )}
    </figure>
  )
}

export default function GuidePage() {
  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      <Navbar />
      <main id="main-content" className="flex-1">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pb-20 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-x-12">
          <header className="lg:col-start-2 lg:row-start-1 max-w-3xl pt-10 pb-6">
            <h1 className="font-serif font-black text-3xl sm:text-4xl text-ink">지니워크 사용 설명서</h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-base text-ink-soft">
              <span>기준 판 {data.version}</span>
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
              <GuideBlock key={i} block={b} />
            ))}
          </article>
        </div>
      </main>
      <Footer />
      <GuideLightbox />
    </div>
  )
}
