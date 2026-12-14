'use client'

/**
 * @파일: components/common/CertificateDocs.tsx
 * @설명: 인증·등록 서류 2종(인공지능제품·서비스 확인서, 저작권 등록증)을 썸네일로 보여주고,
 *        누르면 페이지 안에서 크게 띄운다(브라우저 기본 <dialog> — ESC·바깥 누르기로 닫힘, 구매 바보다 항상 위).
 *        기관 도입(/public-sector)과 회사소개(/about)가 같은 목록을 쓴다 — 두 곳이 갈라지지 않게 여기 한 곳에 둔다.
 *
 *        ⚠️ public/certs의 파일은 가린 사본이다(법인등록번호·위변조 방지 바코드 가림, 2026-12-09 확인).
 *        원본(docs/)은 절대 public/에 넣지 않는다. 내려받기(PDF)는 대표님 결정으로 두지 않는다.
 *        ⚠️ AI 확인서는 「인증」이 아니다 — 인공지능 기술이 활용되었음을 확인하는 서류라 「확인서」로만 쓴다.
 */

import { useRef } from 'react'
import Image from 'next/image'

/** 서류 한 건의 표시 정보 */
interface CertDoc {
  /** 화면 제목 */
  title: string
  /** 발급기관 */
  issuer: string
  /** 번호 이름표(확인번호·등록번호) */
  numberLabel: string
  /** 번호 — 진위 확인용으로 공개 */
  number: string
  /** 발급(확인·등록)일 */
  date: string
  /** 한 줄 설명 */
  note: string
  /** 썸네일(public 기준) */
  thumb: string
  /** 크게 볼 쪽 이미지들(붙임 포함) */
  pages: string[]
}

/** 게시하는 서류 목록 — 값은 서류에 적힌 그대로 옮긴다 */
const CERT_DOCS: CertDoc[] = [
  {
    title: '인공지능제품·서비스 확인서',
    issuer: '한국인공지능·소프트웨어산업협회 (심사: 한국정보통신기술협회 TTA)',
    numberLabel: '확인번호',
    number: 'AI-VER-2026-00013',
    date: '2026년 9월 10일',
    note: '「인공지능 발전과 신뢰 기반 조성 등에 관한 기본법」에 따라 지니워크에 인공지능 기술이 활용되었음을 확인받았습니다.',
    thumb: '/certs/ai-product-confirmation-1-thumb.webp',
    pages: ['/certs/ai-product-confirmation-1.webp', '/certs/ai-product-confirmation-2.webp'],
  },
  {
    title: '저작권 등록증',
    issuer: '한국저작권위원회',
    numberLabel: '등록번호',
    number: 'C-2026-039119',
    date: '2026년 8월 11일',
    note: '지니워크(GenieWork) 프로그램의 저작자가 주식회사 에스엠테크로 등록되어 있습니다.',
    thumb: '/certs/copyright-registration-thumb.webp',
    pages: ['/certs/copyright-registration.webp'],
  },
]

/**
 * @함수명: CertCard
 * @설명: 서류 카드 하나 — 썸네일·「크게 보기」를 누르면 서류 전체 쪽을 창으로 띄웁니다.
 * @매개변수: doc - 서류 표시 정보
 * @반환값: 카드 + 크게 보기 창
 */
function CertCard({ doc }: { doc: CertDoc }) {
  const ref = useRef<HTMLDialogElement>(null)

  /** 창 열기 — 뒤 페이지가 같이 스크롤되지 않게 잠근다(닫힐 때 onClose가 푼다) */
  const open = () => {
    ref.current?.showModal()
    document.documentElement.style.overflow = 'hidden'
  }
  const close = () => ref.current?.close()

  return (
    <li className="border border-rule bg-paper-raised rounded-card p-4 flex flex-col">
      <button
        type="button"
        onClick={open}
        className="block w-full border border-rule rounded-md overflow-hidden bg-paper hover:border-pen/40 transition-colors cursor-zoom-in"
        aria-label={`${doc.title} 크게 보기`}
      >
        <Image src={doc.thumb} alt={`${doc.title} (개인정보 일부 가림)`} width={480} height={676} unoptimized className="w-full h-auto" />
      </button>
      <div className="mt-3 flex-1 text-sm leading-relaxed">
        <p className="font-semibold text-ink">{doc.title}</p>
        <p className="text-ink-soft">{doc.issuer}</p>
        <p className="text-ink-soft">
          {doc.numberLabel} <span className="font-mono text-ink">{doc.number}</span> · {doc.date}
        </p>
        <p className="mt-1.5 text-ink-faint">{doc.note}</p>
      </div>
      <button type="button" onClick={open} className="mt-3 self-start text-sm text-pen underline underline-offset-2 hover:text-pen-dark">
        크게 보기
      </button>

      {/* 바깥(배경)을 누르면 닫힌다 — 안쪽은 div가 덮고 있어 dialog 자신이 눌린 경우만 배경이다 */}
      <dialog
        ref={ref}
        onClose={() => { document.documentElement.style.overflow = '' }}
        onClick={(e) => { if (e.target === e.currentTarget) close() }}
        className="m-auto w-full max-w-3xl max-h-[92vh] rounded-card bg-paper-raised p-0 shadow-2xl backdrop:bg-ink/70"
        aria-label={doc.title}
      >
        <div>
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-rule bg-paper-raised px-4 py-3">
            <p className="text-sm font-semibold text-ink">{doc.title}</p>
            <button type="button" onClick={close} className="shrink-0 rounded-md border border-rule px-3 py-1.5 text-sm text-ink-soft hover:text-ink hover:border-ink-faint">
              닫기
            </button>
          </div>
          <div className="space-y-3 p-3 sm:p-4">
            {doc.pages.map((src, i) => (
              <Image
                key={src}
                src={src}
                alt={`${doc.title} ${i + 1}쪽 (개인정보 일부 가림)`}
                width={1300}
                height={1838}
                unoptimized
                className="w-full h-auto border border-rule"
              />
            ))}
          </div>
        </div>
      </dialog>
    </li>
  )
}

/**
 * @함수명: CertificateDocs
 * @설명: 서류 카드 목록과 가림·진위 확인 안내를 보여줍니다.
 * @매개변수: heading - 칸 제목(기본 「인증·등록 서류」), headingLevel - 제목 태그(기본 h2 · 큰 칸 안에 들어가면 h3)
 * @반환값: 서류 목록 블록
 */
export default function CertificateDocs({ heading = '인증·등록 서류', headingLevel = 'h2' }: { heading?: string; headingLevel?: 'h2' | 'h3' }) {
  const Heading = headingLevel
  return (
    <div>
      <Heading className="text-lg font-bold font-serif text-ink mb-4">{heading}</Heading>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {CERT_DOCS.map((d) => (
          <CertCard key={d.number} doc={d} />
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-faint">
        법인등록번호와 위변조 방지 바코드는 가린 사본입니다. 진위는 위 번호로 발급기관에서 확인하실 수 있습니다.
      </p>
    </div>
  )
}
