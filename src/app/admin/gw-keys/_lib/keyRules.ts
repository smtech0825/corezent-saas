/**
 * @파일: admin/gw-keys/_lib/keyRules.ts
 * @설명: 지니워크 라이선스 관리 화면(개인·기관)이 함께 쓰는 순수 규칙 — PC 수 ↔ tier,
 *        한국 날짜 ↔ 만료 시각, 상태 판정. DB를 읽고 쓰지 않으며 다른 파일을 import하지 않는다
 *        (검사 스크립트 scripts/check-license-rules.mjs가 이 파일만 읽어 실행한다).
 *        ★ 앱 DB 제약과 같은 범위만 허용한다 — tier CHECK `^[0-9]{1,4}pc$`(2026-12-08 실측) 안쪽.
 *        ★ 날짜는 전부 한국 달력 기준이다. 서버(Vercel)는 UTC라 Date의 로컬 메서드를 쓰면 어긋난다.
 */

/** 한국 시각 = UTC + 9시간(서머타임 없음) */
const KST_MS = 9 * 3_600_000
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** 메일 형식 — 기관 발급 정본(orgLicenseSql.validateInput)과 같은 규칙 */
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** 결제 주기 칸(plan)에 넣을 수 있는 값 — DB CHECK: NULL·monthly·yearly */
export const PLAN_VALUES = ['', 'monthly', 'yearly'] as const
export type PlanValue = (typeof PLAN_VALUES)[number]

/**
 * @함수명: pcTier
 * @설명: PC 수를 tier 문자열로 바꿉니다(30 → '30pc'). 1~9999 정수만 받습니다.
 *        '0pc'·'01pc'·소수는 DB는 통과해도 한도가 엉뚱해지므로 여기서 막습니다.
 * @반환값: tier 문자열, 받을 수 없는 값이면 null
 */
export function pcTier(pc: unknown): string | null {
  const s = String(pc ?? '').trim()
  if (!/^[1-9]\d{0,3}$/.test(s)) return null
  return `${s}pc`
}

/**
 * @함수명: tierPcCount
 * @설명: tier 문자열에서 PC 수를 꺼냅니다('30pc' → 30). 형식이 다르면 null.
 */
export function tierPcCount(tier: string | null | undefined): number | null {
  const m = /^(\d{1,4})pc$/.exec(String(tier ?? '').trim())
  return m ? Number(m[1]) : null
}

/**
 * @함수명: isYmd
 * @설명: 'YYYY-MM-DD' 형식이면서 실제로 있는 날짜인지 확인합니다(2월 30일 같은 값 거부).
 */
export function isYmd(value: unknown): boolean {
  const m = YMD_RE.exec(String(value ?? ''))
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

/**
 * @함수명: kstEndOfDayIso
 * @설명: 한국 날짜의 그날 밤 23:59:59를 저장용 시각(ISO)으로 바꿉니다.
 *        개인 라이선스에 쓴다. 기관 키는 값이 다르다 — orgExpiryIso를 쓸 것.
 * @반환값: ISO 문자열, 날짜가 올바르지 않으면 null
 */
export function kstEndOfDayIso(ymd: string): string | null {
  if (!isYmd(ymd)) return null
  return new Date(`${ymd}T23:59:59+09:00`).toISOString()
}

/**
 * @함수명: orgExpiryIso
 * @설명: 기관 키의 만료 시각 — 기관 발급 DB 함수(issue_org_license)가 실제로 넣는 값과 같다.
 *        ★ 그 함수의 식 `(contract_end + 1) AT TIME ZONE 'Asia/Seoul' - 1초`는 DB 세션 시간대가
 *          UTC라 「종료일 다음 날 08:59:59 UTC」(= 한국 다음 날 17:59:59)가 된다(2026-12-08 운영 DB
 *          기관 10곳 전부 이 값). 「종료일 밤 23:59:59」가 아니다. 여기서 임의로 바로잡으면
 *          이미 발급된 키의 만료가 저장할 때마다 18시간 당겨지므로, DB가 넣는 값을 그대로 따른다.
 * @반환값: ISO 문자열, 날짜가 올바르지 않으면 null
 */
export function orgExpiryIso(ymd: string): string | null {
  if (!isYmd(ymd)) return null
  return new Date(new Date(`${ymd}T08:59:59Z`).getTime() + 86_400_000).toISOString()
}

/**
 * @함수명: csvCell
 * @설명: CSV 한 칸 — 따옴표로 감싸고, 엑셀이 수식으로 읽는 첫 글자(= + - @)는 앞에 '를 붙여 막는다.
 */
export function csvCell(value: string): string {
  const s = /^[=+\-@]/.test(value) ? `'${value}` : value
  return `"${s.replace(/"/g, '""')}"`
}

/** 저장된 시각을 한국 날짜('YYYY-MM-DD')로 — 값이 없으면 빈 문자열 */
export function kstYmd(iso: string | null | undefined): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? '' : new Date(t + KST_MS).toISOString().slice(0, 10)
}

/** 저장된 시각을 한국 시각('YYYY-MM-DD HH:mm:ss')으로 — 값이 없으면 빈 문자열 */
export function kstDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? '' : new Date(t + KST_MS).toISOString().slice(0, 19).replace('T', ' ')
}

/** 지금의 한국 날짜('YYYY-MM-DD') */
export function kstToday(now: Date = new Date()): string {
  return new Date(now.getTime() + KST_MS).toISOString().slice(0, 10)
}

/** 지금의 한국 달('YYYY-MM') — 기관 충전 SQL의 `to_char(now() AT TIME ZONE 'Asia/Seoul','YYYY-MM')`와 같다 */
export function kstMonth(now: Date = new Date()): string {
  return kstToday(now).slice(0, 7)
}

/**
 * @함수명: addMonthsYmd
 * @설명: 날짜에 n개월을 더합니다. 그 달에 그 날이 없으면 말일로 맞춥니다(1/31 + 1개월 = 2/28·29).
 * @반환값: 'YYYY-MM-DD', 입력이 올바르지 않으면 빈 문자열
 */
export function addMonthsYmd(ymd: string, n: number): string {
  const m = YMD_RE.exec(ymd)
  if (!m || !isYmd(ymd) || !Number.isInteger(n)) return ''
  const first = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + n, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(Number(m[3]), last))
  return first.toISOString().slice(0, 10)
}

/** 라이선스 한 줄의 상태 — 사용 중 / 곧 만료(30일 안) / 만료 / 중지 */
export type KeyState = 'active' | 'soon' | 'expired' | 'stopped'

/** 곧 만료로 보는 기간(일) */
export const SOON_DAYS = 30

/**
 * @함수명: keyState
 * @설명: 앱 인증(validate)과 같은 순서로 상태를 판정합니다 — 중지가 먼저, 그다음 만료.
 *        만료일이 비어 있으면 기한 없음(사용 중)입니다.
 */
export function keyState(isActive: boolean, expiresAt: string | null | undefined, now: Date = new Date()): KeyState {
  if (!isActive) return 'stopped'
  if (!expiresAt) return 'active'
  const t = new Date(expiresAt).getTime()
  if (Number.isNaN(t)) return 'active'
  if (t < now.getTime()) return 'expired'
  return t < now.getTime() + SOON_DAYS * 86_400_000 ? 'soon' : 'active'
}

/** 상태별 화면 글자·색 — 목록과 상세가 같은 값을 쓴다 */
export const KEY_STATE_VIEW: Record<KeyState, { label: string; cls: string }> = {
  active: { label: '사용 중', cls: 'text-ok bg-ok-soft border border-ok/20' },
  soon: { label: '곧 만료', cls: 'text-caution bg-caution-soft border border-caution/20' },
  expired: { label: '만료', cls: 'text-danger bg-danger-soft border border-danger/20' },
  stopped: { label: '중지', cls: 'text-ink-soft bg-paper-shade border border-rule' },
}
