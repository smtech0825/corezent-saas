/**
 * @파일: lib/terms-revision.ts
 * @설명: 이용약관 개정(회사 정보, 제5조 1·2항, 부칙)의 공지일과 시행일. 개인정보 처리방침 개정(lib/privacy-revision.ts)과 같은 방식이다.
 *          - 시행일 전날까지 : /legal/terms는 지금 약관이고 맨 위에 개정 예고가 붙는다. 바뀌는 약관은 /legal/terms/revised
 *          - 시행일부터      : /legal/terms가 새 약관으로 바뀌고, 지금 약관은 /legal/terms/2026-12-16에 남는다(다시 배포할 필요 없음)
 *        ⚠️ 새 제5조 1항은 「부가세를 뺀 금액과 결제 금액을 함께 표시」다. 요금 화면과 결제 금액도 시행일에 같이 바뀌어야 한다.
 *        순수 상수·함수만 둔다. 검사: node scripts/check-terms-revision.mjs
 */

/**
 * 처음 공지한 날, 예고를 고친 날, 시행일(한국 날짜). 회원에게 불리한 변경은 30일 전에 공지(약관 제2조 2항)
 * 이므로 예고를 고칠 때마다 고친 날부터 시행일까지 30일이 남는지 본다.
 */
export const TERMS_NOTICE_ON = '2027-01-02'
export const TERMS_NOTICE_UPDATED_ON = '2027-01-03'
export const TERMS_EFFECTIVE_ON = '2027-02-10'

export interface TermsRevision {
  /** 처음 공지한 날(예: 2027년 1월 2일) */
  noticeLabel: string
  /** 예고를 고친 날(예: 2027년 1월 3일) */
  updatedLabel: string
  /** 시행일(예: 2027년 2월 10일) */
  effectiveLabel: string
  inEffect: boolean
}

/** 'YYYY-MM-DD' → '2027년 2월 10일' */
function ymdLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

/**
 * @함수명: termsRevision
 * @설명: 개정 약관의 공지일·시행일 글과 시행 여부를 돌려줍니다. 날짜는 한국 기준입니다.
 * @매개변수: now - 기준 시각
 */
export function termsRevision(now: Date = new Date()): TermsRevision {
  const today = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  return {
    noticeLabel: ymdLabel(TERMS_NOTICE_ON),
    updatedLabel: ymdLabel(TERMS_NOTICE_UPDATED_ON),
    effectiveLabel: ymdLabel(TERMS_EFFECTIVE_ON),
    inEffect: today >= TERMS_EFFECTIVE_ON,
  }
}
