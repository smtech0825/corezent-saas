import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * @파일: lib/trial.ts
 * @설명: 무료 체험 공용 값과 신청 주소 헬퍼 — 관리자 설정(front_settings)에서 주소를 읽는다.
 *        상수는 클라이언트(설정 화면·체험 버튼)에서도 쓰지만, fetchTrialApplyUrl은 서버 전용
 *        (admin 클라이언트를 받는 쪽에서만) 호출한다. 키 발급은 lib/trial-issue.ts(서버 전용).
 *        ★ 체험 조건(2026-12-14 대표님 결정, 수정계획 2-4): 받은 날부터 14일 · PC 1대 ·
 *          한 분당 평생 한 번 · 하루 30개(2026-12-23부터, 관리자 설정에서 고침). 조건 글자는 아래 상수로만 쓴다(화면마다 숫자를 적지 말 것).
 *        주소 규칙: 「/trial」(사이트 안 체험 화면 — 같은 창) 또는 http/https 바깥 주소(설문 — 새 창).
 *        폴백 규칙: 설정 행이 아예 없으면(만든 적 없음) 기본 주소, 행이 있는데 값을
 *        비웠으면 관리자가 끈 것으로 보고 빈 문자열(=버튼 숨김)을 돌려준다.
 *        조회 실패·주소 형식 이상도 빈 문자열 — 눌러도 아무 데도 안 가는 버튼은 그리지 않는다.
 */

/** 사이트 안 체험 화면 주소 — 관리자 설정의 체험 주소가 이 값이면 바로 발급이 켜진다 */
export const TRIAL_PAGE_PATH = '/trial'
/** 체험 기간(일) — 받은 날부터 이 날수 뒤 그날 밤 23:59:59(한국)까지 */
export const TRIAL_DAYS = 14
/** 체험 키 이메일의 보관 기간. 방침 2장과 신청서 동의가 이 글을 함께 쓴다. 실제로 지우는 기준은 라이선스 DB 함수(license-migrations/013) */
export const TRIAL_EMAIL_KEEP =
  '키를 발급한 날부터 1년. 회사가 기간을 늘려 드린 키는 늘린 기간이 끝난 날부터 1년, 사용 기한을 없애 드린 키는 이용이 끝난 날부터 1년. 탈퇴해도 이 기간 동안 남습니다.'
/** 하루(한국 날짜)에 내주는 체험 키 수의 기본값. 관리자 → 설정 → 일반 설정에서 바꾼다 */
export const TRIAL_DAILY_CAP_DEFAULT = 30
export const TRIAL_DAILY_CAP_KEY = 'trial_daily_cap'
/** 설정에 넣을 수 있는 가장 큰 수(잘못 눌러 0이 더 붙는 것을 막는다) */
export const TRIAL_DAILY_CAP_MAX = 500

/**
 * @함수명: parseTrialDailyCap
 * @설명: 설정에 적힌 하루 상한을 숫자로 바꿉니다. 1~500의 정수가 아니면 null입니다.
 */
export function parseTrialDailyCap(raw: unknown): number | null {
  const s = String(raw ?? '').trim()
  const n = /^\d{1,3}$/.test(s) ? Number(s) : 0
  return n >= 1 && n <= TRIAL_DAILY_CAP_MAX ? n : null
}

/**
 * @함수명: fetchTrialDailyCap
 * @설명: 하루 발급 상한을 읽습니다. 비었거나 읽지 못하면 기본값(30)을 씁니다. 서버 전용.
 */
export async function fetchTrialDailyCap(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.from('front_settings').select('value').eq('key', TRIAL_DAILY_CAP_KEY).maybeSingle()
  if (error) console.error('[trial] 하루 상한 설정 조회 실패(기본값 사용):', error.message)
  return parseTrialDailyCap(data?.value) ?? TRIAL_DAILY_CAP_DEFAULT
}

/** front_settings 키 — 관리자 → 설정 → 일반 설정에서 편집한다 */
export const TRIAL_APPLY_URL_KEY = 'trial_apply_url'

/** 설정이 비었을 때 쓰는 기본 신청 주소(구글 폼 — 2026-08-16 대표님 확정) */
export const TRIAL_APPLY_URL_DEFAULT =
  'https://docs.google.com/forms/d/e/1FAIpQLSfBv9v_TOpPv4sgBBZLdD4qIG9DJjcHn_9-Nya8CNTiftgR-w/viewform?usp=header'

/**
 * @함수명: isUsableTrialUrl
 * @설명: 버튼에 걸 수 있는 주소인지 — 사이트 안 경로(/로 시작) 또는 http/https 주소.
 *        「//」·「/\」로 시작하면 브라우저가 바깥 주소로 읽으므로 사이트 안 경로로 치지 않는다.
 */
export function isUsableTrialUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) || /^\/(?![/\\])/.test(url)
}

/**
 * @함수명: fetchTrialApplyUrl
 * @설명: 관리자 설정에서 체험 신청 주소를 읽습니다. 행이 없으면 기본 주소, 행이 있는데
 *        값이 비면 관리자가 버튼을 끈 것이므로 빈 문자열을 돌려줍니다(버튼 숨김).
 *        사이트 안 경로도 http/https도 아닌 값(잘못 저장)은 빈 문자열 — 깨진 링크를 손님에게 내보내지 않습니다.
 * @매개변수: client - 서버용 Supabase 클라이언트
 * @반환값: 신청 주소(정상) 또는 ''(버튼을 그리지 않는다)
 */
export async function fetchTrialApplyUrl(client: SupabaseClient): Promise<string> {
  try {
    const { data, error } = await client
      .from('front_settings')
      .select('value')
      .eq('key', TRIAL_APPLY_URL_KEY)
      .maybeSingle()
    if (error) return ''
    // 행 없음 = 설정을 만든 적 없음 → 기본 주소 / 행 있음 = 관리자가 저장한 값 그대로(비움 = 끔)
    // String() — value 컬럼이 jsonb라 문자열이 아닌 값이 들어와도 조용히 죽지 않게
    const url = data ? String(data.value ?? '').trim() : TRIAL_APPLY_URL_DEFAULT
    return isUsableTrialUrl(url) ? url : ''
  } catch {
    return ''
  }
}

/**
 * @함수명: isTrialOver
 * @설명: 체험 키가 끝났는지(멈춤 또는 마지막 날 지남). 서버 화면과 브라우저 단추가 같은 규칙을 쓰려고 여기 둔다.
 * @매개변수: t - { isActive, expiresAt } / now - 기준 시각
 */
export function isTrialOver(t: { isActive: boolean; expiresAt: string | null }, now: number = Date.now()): boolean {
  return !t.isActive || (t.expiresAt !== null && new Date(t.expiresAt).getTime() < now)
}

/** 체험 키 마지막 날을 한국 날짜로(예: 2026년 12월 28일) — 서버·브라우저 어디서 그려도 같은 글자 */
export function trialDateLabel(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso))
}
