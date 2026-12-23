/**
 * @파일: lib/privacy-revision.ts
 * @설명: 개인정보 처리방침 개정(무료 체험 신청서를 웹사이트에서 받음)의 공지일과 시행일.
 *        ★ 대표님이 「공지」라고 하시면 PRIVACY_NOTICE_ON에 그날 한국 날짜를 적고 배포한다. 그 밖에 고칠 것은 없다.
 *          - null        : 공지 전. 방문자에게는 아무것도 달라지지 않고, 새 글은 관리자만 미리 본다(/legal/privacy/revised)
 *          - 공지한 뒤   : 지금 방침 맨 위에 개정 예고가 붙고, 새 글을 누구나 볼 수 있다
 *          - 시행일부터  : /legal/privacy가 새 글로 바뀌고, 지금 글은 /legal/privacy/2026-12-16에 남는다(다시 배포할 필요 없음)
 *        순수 상수·함수만 둔다. 검사: node scripts/check-privacy-revision.mjs
 */

/** 공지한 날(한국 날짜 'YYYY-MM-DD'). 공지 전에는 null */
export const PRIVACY_NOTICE_ON: string | null = '2026-12-23'

/** 방침 12장 : 중요한 변경은 30일 전에 공지 */
const NOTICE_DAYS = 30

export interface PrivacyRevision {
  /** 공지한 날(예: 2026년 12월 24일) */
  noticeLabel: string
  /** 시행일(예: 2027년 1월 23일) */
  effectiveLabel: string
  inEffect: boolean
}

/** 'YYYY-MM-DD' → '2027년 1월 23일' */
function ymdLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

/** 지금의 한국 날짜 'YYYY-MM-DD' */
export function koreaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
}

/**
 * @함수명: privacyRevision
 * @설명: 공지일로 시행일(30일 뒤)과 시행 여부를 정합니다. 날짜는 모두 한국 기준입니다.
 * @매개변수: noticeOn - 공지한 날 / now - 기준 시각
 * @반환값: 공지 전이면 null
 */
export function privacyRevision(noticeOn: string | null = PRIVACY_NOTICE_ON, now: Date = new Date()): PrivacyRevision | null {
  if (!noticeOn) return null
  const effective = new Date(`${noticeOn}T00:00:00Z`)
  effective.setUTCDate(effective.getUTCDate() + NOTICE_DAYS)
  const effectiveOn = effective.toISOString().slice(0, 10)
  return { noticeLabel: ymdLabel(noticeOn), effectiveLabel: ymdLabel(effectiveOn), inEffect: koreaToday(now) >= effectiveOn }
}
