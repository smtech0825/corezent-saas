/**
 * @파일: lib/support-categories.ts
 * @설명: 고객지원 문의 유형의 단일 출처 — 값(slug)·한국어 라벨.
 *        제출 폼(dashboard/support)·관리자 목록/상세(admin/support)·DB CHECK(062)가
 *        전부 이 목록과 일치해야 한다. 값을 바꾸면 062 CHECK도 함께 바꿔야 한다.
 */

/** 문의 유형 값 목록 — 062 마이그레이션의 CHECK와 동일 순서 */
export const SUPPORT_CATEGORIES = [
  { value: 'install_fail', label: '설치 실패' },
  { value: 'key_auth',     label: '키 인증' },
  { value: 'pc_change',    label: 'PC 변경' },
  { value: 'receipt',      label: '증빙 요청' },
  { value: 'ai_key',       label: 'AI 키 오류' },
  { value: 'other',        label: '기타' },
] as const

/**
 * 답변 시간 안내 — 대표님 확정 문구(2026-12-13). 문의 화면(회원·비회원)이 모두 이 한 곳을 쓴다.
 * 관리자 답변은 대시보드와 메일(support/[id] 답변 알림) 둘 다로 가므로 「메일로」가 사실과 맞다.
 */
export const SUPPORT_REPLY_TIME = '평일 오전 9시~오후 6시에 확인하며, 영업일 기준 1일 안에 메일로 답변드립니다.'

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]['value']

/**
 * @함수명: isSupportCategory
 * @설명: 문자열이 유효한 문의 유형 값인지 판정합니다(폼 값 검증용).
 * @매개변수: v - 검사할 문자열
 * @반환값: 유효하면 true
 */
export function isSupportCategory(v: string): v is SupportCategory {
  return SUPPORT_CATEGORIES.some((c) => c.value === v)
}

/**
 * @함수명: supportCategoryLabel
 * @설명: 유형 값을 한국어 라벨로 바꿉니다. 모르는 값(과거 데이터 등)은 그대로 돌려줍니다.
 * @매개변수: v - 유형 값(없으면 null)
 * @반환값: 화면 표시용 라벨(값이 없으면 '—')
 */
export function supportCategoryLabel(v: string | null | undefined): string {
  if (!v) return '—'
  return SUPPORT_CATEGORIES.find((c) => c.value === v)?.label ?? v
}

/** 문의 상태 한국어 이름 — 고객 화면(TicketList)과 같은 말을 관리자 화면에도 쓴다 */
const STATUS_LABELS: Record<string, string> = { open: '접수됨', answered: '답변 완료', closed: '종료됨' }

/** 우선순위 한국어 이름 — 고객 제출 폼(TicketForm)의 선택지와 같은 말 */
const PRIORITY_LABELS: Record<string, string> = { low: '낮음', normal: '보통', high: '높음', urgent: '긴급' }

/**
 * @함수명: supportStatusLabel
 * @설명: 문의 상태 값(open 등)을 한국어로 바꿉니다. 모르는 값은 그대로 돌려줍니다.
 * @매개변수: v - support_tickets.status 값
 * @반환값: 화면 표시용 이름
 */
export function supportStatusLabel(v: string | null | undefined): string {
  if (!v) return '—'
  return STATUS_LABELS[v] ?? v
}

/**
 * @함수명: supportPriorityLabel
 * @설명: 우선순위 값(urgent 등)을 한국어로 바꿉니다. 모르는 값은 그대로 돌려줍니다.
 * @매개변수: v - support_tickets.priority 값
 * @반환값: 화면 표시용 이름
 */
export function supportPriorityLabel(v: string | null | undefined): string {
  if (!v) return '—'
  return PRIORITY_LABELS[v] ?? v
}
