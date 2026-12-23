/**
 * @파일: lib/trial-issue.ts
 * @설명: 지니워크 무료 체험 키 바로 발급(2026-12-14 수정계획 2-4, 대표님 결정 「한 분당 평생 1회 · 14일」, 하루 상한은 관리자 설정 trial_daily_cap).
 *        ★ 쓰는 곳은 지니워크 라이선스 전용 DB(GW_SUPABASE_*)의 license_keys 한 줄뿐이다 — 표 구조는 바꾸지 않는다.
 *        키 모양은 예전 체험 키와 같다: test-소문자·숫자 8자, 1pc, source 'tester'.
 *          (체험용 AI 중계 tester-ai-proxy가 「test」로 시작하는 키만 받는다 — GW- 키로 만들면 체험 AI를 못 쓴다)
 *        평생 1회를 지키는 세 겹:
 *          ① 계정 — 키를 회원 번호에서 만든다(HMAC). 같은 회원은 늘 같은 키라 DB 유일 제약으로 두 번 못 들어간다
 *             (두 번 눌러도, 두 창에서 동시에 눌러도 한 줄).
 *          ② 메일 — 같은 메일로 받은 체험 키가 이미 있으면 새로 만들지 않고 그 키를 보여 준다(설문으로 받은 분 포함).
 *          ③ PC — 다른 체험 키를 쓴 적 있는 PC에서는 인증을 거절한다(trialUsedOnThisPc — 앱 인증 경로에서 부른다).
 *        서버 전용 — 서비스 키를 읽으므로 클라이언트에서 import 금지.
 */

import 'server-only'
import { createHmac } from 'node:crypto'
import { licenseClientFor } from '@/app/api/license/_lib_supabase'
import { kstToday, kstEndOfDayIso, TRIAL_SOURCES } from '@/app/admin/gw-keys/_lib/keyRules'
import { TRIAL_DAYS } from '@/lib/trial'

/** 체험 키 앞글자 — 체험 AI 중계가 이 글자로 시작하는 키만 받는다 */
const TRIAL_PREFIX = 'test-'
/** 키 글자(예전 체험 키 31개와 같은 소문자·숫자) */
const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'
/** 사이트가 만드는 체험 키의 출처 값 — 관리자 목록의 「무료 체험」 구분과 같은 값 */
const SITE_TRIAL_SOURCE = 'tester'

/** 체험 키 한 줄(화면·메일용) */
export interface TrialKey {
  key: string
  expiresAt: string | null
  isActive: boolean
}

/** 발급 결과 */
export type ClaimResult =
  | { status: 'issued'; trial: TrialKey; capReached: boolean }
  | { status: 'already'; trial: TrialKey }
  | { status: 'sold_out' }
  | { status: 'failed'; reason: string }

/**
 * @함수명: trialKeyFor
 * @설명: 회원 번호로 그 회원의 체험 키를 만듭니다. 같은 회원은 늘 같은 키입니다.
 *        비밀값은 지니워크 DB 서비스 키를 씁니다(브라우저에 나가지 않는 값). ★ 이 값을 바꾸면 키 모양도 바뀌어
 *        가입 메일과 다른 메일로 받은 회원은 ② 메일 확인에 걸리지 않고 한 번 더 받을 수 있습니다.
 * @매개변수: userId - 사이트 회원 번호(auth.users.id)
 */
export function trialKeyFor(userId: string): string {
  const secret = process.env.GW_SUPABASE_SERVICE_ROLE_KEY ?? ''
  if (!secret) throw new Error('GW_SUPABASE_SERVICE_ROLE_KEY 없음 — 체험 키를 만들 수 없습니다')
  const mac = createHmac('sha256', secret).update(`geniework-trial:${userId}`).digest()
  // ponytail: 바이트 % 36은 글자마다 아주 조금 치우친다(키 추측에는 영향 없는 수준). 겹침은 아래에서 메일로 다시 확인한다.
  const body = Array.from(mac.subarray(0, 8), (b) => KEY_CHARS[b % KEY_CHARS.length]).join('')
  return `${TRIAL_PREFIX}${body}`
}

/** ilike 특수문자(\ % _)를 글자 그대로 찾게 바꾼다 — 메일의 밑줄(_)이 아무 글자로 읽히지 않게.
 *  *는 막을 방법이 없어(DB 주소 규칙이 %로 읽는다) 한 글자 자리(_)로 바꾼다. 그래서 찾은 뒤 메일이 똑같은지 다시 본다 */
function likeExact(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/\*/g, '_')
}

/** 받은 날(한국)부터 TRIAL_DAYS일 뒤 그날 밤 23:59:59(한국) */
function trialExpiresAt(now: Date = new Date()): string {
  const start = new Date(`${kstToday(now)}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() + TRIAL_DAYS)
  return kstEndOfDayIso(start.toISOString().slice(0, 10)) as string
}

type Row = { license_key: string; buyer_email: string | null; expires_at: string | null; is_active: boolean }
const toTrial = (r: Row): TrialKey => ({ key: r.license_key, expiresAt: r.expires_at, isActive: r.is_active })

/**
 * @함수명: findTrialFor
 * @설명: 이 회원이 이미 받은 체험 키를 찾습니다(① 회원 번호로 만든 키 → ② 같은 메일의 체험 키).
 *        ①은 메일이 달라도 그 회원의 키입니다(다른 메일을 확인하고 받았거나 가입 메일을 바꾼 경우).
 *        키가 회원 번호에서 계산되므로 남의 키와 겹칠 일은 사실상 없습니다(36의 8제곱분의 1).
 * @매개변수: userId - 회원 번호 / email - 확인된 메일(소문자). 비어 있으면 ①만 봅니다
 * @반환값: 체험 키 또는 null. 조회가 실패하면 예외를 던집니다(「없음」으로 오해해 새로 만들지 않게).
 */
export async function findTrialFor(userId: string, email: string): Promise<TrialKey | null> {
  const gw = licenseClientFor('geniework')
  const mine = trialKeyFor(userId)
  const { data: byKey, error: e1 } = await gw
    .from('license_keys').select('license_key, buyer_email, expires_at, is_active').eq('license_key', mine).maybeSingle()
  if (e1) throw new Error(`체험 키 조회 실패: ${e1.message}`)
  if (byKey) return toTrial(byKey as Row)
  if (!email) return null

  const { data: byMail, error: e2 } = await gw
    .from('license_keys').select('license_key, buyer_email, expires_at, is_active')
    .ilike('buyer_email', likeExact(email))
    .or(`source.in.(${TRIAL_SOURCES.join(',')}),license_key.like.${TRIAL_PREFIX}*`)
    .order('issued_at', { ascending: false }).limit(50)
  if (e2) throw new Error(`체험 키 조회 실패: ${e2.message}`)
  const hit = ((byMail ?? []) as Row[]).find((r) => (r.buyer_email ?? '').trim().toLowerCase() === email)
  return hit ? toTrial(hit) : null
}

/**
 * @함수명: claimTrial
 * @설명: 체험 키를 한 번만 만들어 줍니다. 이미 받았으면 그 키를, 오늘 수량이 다 나갔으면 sold_out을 돌려줍니다.
 * @매개변수: userId - 회원 번호 / email - 확인된 메일(소문자) / dailyCap - 하루 상한 /
 *        viaGate - 관문을 거쳤는지. 거친 키만 발급 1년 뒤 이메일을 지운다(라이선스 DB 011의 예약 작업)
 */
export async function claimTrial(userId: string, email: string, dailyCap: number, viaGate: boolean): Promise<ClaimResult> {
  try {
    const existing = await findTrialFor(userId, email)
    if (existing) return { status: 'already', trial: existing }

    const gw = licenseClientFor('geniework')
    const key = trialKeyFor(userId)

    // 하루 수량(한국 날짜) : 사이트가 발급한 체험 키만 센다. 관리자가 직접 만든 체험 키는 trial_issuer가 비어 있어 빠진다
    // ponytail: 세기와 넣기 사이에 동시에 들어온 요청은 하루 수량을 한두 개 넘길 수 있다(키당 AI 비용 상한이 따로 있음).
    const { count, error: cErr } = await gw
      .from('license_keys').select('license_key', { count: 'exact', head: true })
      .not('trial_issuer', 'is', null).gte('issued_at', `${kstToday()}T00:00:00+09:00`)
    if (cErr) throw new Error(`오늘 발급 수 확인 실패: ${cErr.message}`)
    if ((count ?? 0) >= dailyCap) return { status: 'sold_out' }

    const row = {
      license_key: key, tier: '1pc', product: 'geniework', source: SITE_TRIAL_SOURCE,
      buyer_email: email, expires_at: trialExpiresAt(), is_active: true, plan: null,
      trial_issuer: viaGate ? 'gate' : 'site',
    }
    const { error } = await gw.from('license_keys').insert(row)
    if (error) {
      // 같은 회원이 동시에 두 번 누른 경우 — 먼저 들어간 키를 그대로 보여 준다
      if ((error as { code?: string }).code === '23505') {
        const again = await findTrialFor(userId, email)
        if (again) return { status: 'already', trial: again }
      }
      throw new Error(`체험 키 저장 실패: ${error.message}`)
    }
    return { status: 'issued', trial: { key, expiresAt: row.expires_at, isActive: true }, capReached: (count ?? 0) + 1 >= dailyCap }
  } catch (err) {
    console.error('[trial] 체험 키 발급 실패:', err instanceof Error ? err.message : String(err))
    return { status: 'failed', reason: '체험 키를 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }
  }
}

/**
 * @함수명: trialUsedOnThisPc
 * @설명: 이 PC가 다른 체험 키로 인증한 적이 있는지 봅니다(③ PC 기준 평생 1회).
 *        지금 등록된 PC(hwid_mapping)와 지난 등록 기록(license_event_log — PC 변경으로 지워진 것까지)을 함께 봅니다.
 *        조회가 실패하면 막지 않습니다(일시 오류로 정상 인증을 막지 않게 — 체험 AI 비용은 키마다 상한이 따로 있다).
 * @매개변수: key - 지금 인증하려는 체험 키 / hwid - 이 PC 값
 * @반환값: 다른 체험 키로 쓴 적이 있으면 true
 */
export async function trialUsedOnThisPc(key: string, hwid: string): Promise<boolean> {
  try {
    const gw = licenseClientFor('geniework')
    const [now, past] = await Promise.all([
      gw.from('hwid_mapping').select('license_key').eq('hwid', hwid).like('license_key', 'test%').neq('license_key', key).limit(1),
      gw.from('license_event_log').select('license_key').eq('event_type', 'register').eq('hwid', hwid)
        .like('license_key', 'test%').neq('license_key', key).limit(1),
    ])
    if (now.error || past.error) {
      console.error('[trial] 같은 PC 확인 실패(막지 않음):', now.error?.message ?? past.error?.message)
      return false
    }
    return (now.data ?? []).length > 0 || (past.data ?? []).length > 0
  } catch (err) {
    console.error('[trial] 같은 PC 확인 실패(막지 않음):', err instanceof Error ? err.message : String(err))
    return false
  }
}
