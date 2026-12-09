/**
 * @파일: components/common/CertificateDocs.tsx
 * @설명: 인증·등록 서류 2종(인공지능제품·서비스 확인서, 저작권 등록증)을 썸네일로 보여준다.
 *        기관 도입(/public-sector)과 회사소개(/about)가 같은 목록을 쓴다 — 두 곳이 갈라지지 않게 여기 한 곳에 둔다.
 *
 *        ⚠️ public/certs의 파일은 가린 사본이다(법인등록번호·위변조 방지 바코드 가림, 글자층·서명 필드·
 *        메타데이터 없음 확인 2026-12-09). 원본 PDF(docs/)는 절대 public/에 넣지 않는다.
 *        ⚠️ AI 확인서는 「인증」이 아니다 — 인공지능 기술이 활용되었음을 확인하는 서류라 「확인서」로만 쓴다.
 */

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
  /** 썸네일·원본 크기 이미지·내려받기 PDF 경로(public 기준) */
  thumb: string
  full: string
  pdf: string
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
    full: '/certs/ai-product-confirmation-1.webp',
    pdf: '/certs/ai-product-confirmation.pdf',
  },
  {
    title: '저작권 등록증',
    issuer: '한국저작권위원회',
    numberLabel: '등록번호',
    number: 'C-2026-039119',
    date: '2026년 8월 11일',
    note: '지니워크(GenieWork) 프로그램의 저작자가 주식회사 에스엠테크로 등록되어 있습니다.',
    thumb: '/certs/copyright-registration-thumb.webp',
    full: '/certs/copyright-registration.webp',
    pdf: '/certs/copyright-registration.pdf',
  },
]

/**
 * @함수명: CertificateDocs
 * @설명: 서류 썸네일 2개와 발급기관·날짜·번호를 보여줍니다. 썸네일을 누르면 큰 이미지가 새 탭에서 열립니다.
 * @매개변수: heading - 칸 제목(기본 「인증·등록 서류」)
 * @반환값: 서류 목록 블록
 */
export default function CertificateDocs({ heading = '인증·등록 서류' }: { heading?: string }) {
  return (
    <div>
      <h2 className="text-lg font-bold font-serif text-ink mb-4">{heading}</h2>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {CERT_DOCS.map((d) => (
          <li key={d.number} className="border border-rule bg-paper-raised rounded-card p-4 flex flex-col">
            <a
              href={d.full}
              target="_blank"
              rel="noopener noreferrer"
              className="block border border-rule rounded-md overflow-hidden bg-paper hover:border-pen/40 transition-colors"
              aria-label={`${d.title} 크게 보기 (새 탭)`}
            >
              <Image src={d.thumb} alt={`${d.title} (개인정보 일부 가림)`} width={480} height={676} className="w-full h-auto" />
            </a>
            <div className="mt-3 flex-1 text-sm leading-relaxed">
              <p className="font-semibold text-ink">{d.title}</p>
              <p className="text-ink-soft">{d.issuer}</p>
              <p className="text-ink-soft">
                {d.numberLabel} <span className="font-mono text-ink">{d.number}</span> · {d.date}
              </p>
              <p className="mt-1.5 text-ink-faint">{d.note}</p>
            </div>
            <div className="mt-3 flex gap-4 text-sm">
              <a href={d.full} target="_blank" rel="noopener noreferrer" className="text-pen underline underline-offset-2 hover:text-pen-dark">
                크게 보기
              </a>
              <a href={d.pdf} download className="text-pen underline underline-offset-2 hover:text-pen-dark">
                PDF 내려받기
              </a>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-faint">
        법인등록번호와 위변조 방지 바코드는 가린 사본입니다. 진위는 위 번호로 발급기관에서 확인하실 수 있습니다.
      </p>
    </div>
  )
}
