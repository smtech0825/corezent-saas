/**
 * @파일: lib/certificates.ts
 * @설명: 게시하는 인증·등록 서류 목록(단일 출처) — 기관 도입·회사소개의 서류 카드(CertificateDocs)와
 *        홈 「믿을 근거」 띠(TrustStrip)가 같은 번호를 읽는다(2026-12-14 수정계획 2-11에서 이리로 옮김).
 *        서버·클라이언트 어느 쪽에서도 import할 수 있게 'use client' 파일 밖에 둔다.
 *        ⚠️ public/certs의 파일은 가린 사본이다. 원본(docs/)은 절대 public/에 넣지 않는다.
 *        ⚠️ AI 확인서는 「인증」이 아니다 — 「확인서」로만 쓴다.
 */

/** 서류 한 건의 표시 정보 */
export interface CertDoc {
  /** 화면 제목 */
  title: string
  /** 짧은 이름(띠처럼 좁은 자리용) */
  shortTitle: string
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
export const CERT_DOCS: CertDoc[] = [
  {
    title: '인공지능제품·서비스 확인서',
    shortTitle: '인공지능제품·서비스 확인서',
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
    shortTitle: '저작권 등록',
    issuer: '한국저작권위원회',
    numberLabel: '등록번호',
    number: 'C-2026-039119',
    date: '2026년 8월 11일',
    note: '지니워크(GenieWork) 프로그램의 저작자가 주식회사 에스엠테크로 등록되어 있습니다.',
    thumb: '/certs/copyright-registration-thumb.webp',
    pages: ['/certs/copyright-registration.webp'],
  },
]
