/**
 * @파일: lib/trial-gate.ts
 * @설명: 무료 체험 관문(이메일 확인 → 신청서)의 단일 확인 창구(077_trial_applications.sql).
 *        체험 키를 만들기 전에는 반드시 checkTrialGate를 거친다. 화면이 보낸 말은 믿지 않고 DB와 로그인 정보만 본다.
 *        켜고 끄기: front_settings.trial_gate = 'off'(처음 값) / 'on' / 회원 번호(그 회원에게만 켜서 시험).
 *        휴대폰 인증은 하지 않는다(2026-12-23 대표님 결정 : 같은 PC의 두 번째 체험을 앱 인증에서 이미 막는다).
 *        ★ 켜기 전에 개인정보처리방침 개정과 사전 공지가 끝나야 한다.
 *        서버 전용. 클라이언트에서 import 금지.
 */

import 'server-only'
import type { SupabaseClient, User } from '@supabase/supabase-js'

const TRIAL_GATE_KEY = 'trial_gate'
/** 네이버 로그인 이름(Supabase에는 custom:naver로 들어 있다) */
const NAVER = /^(custom:)?naver$/i

/** 관문이 쓰는 신청 기록 한 줄 */
export interface TrialApplication {
  user_id: string
  pending_email: string | null
  email_token_hash: string | null
  email_sent_at: string | null
  email_sent_count: number
  verified_email: string | null
  email_verified_at: string | null
  submitted_at: string | null
  optional_agreed_at: string | null
  org_name: string | null
  org_type: string | null
  org_type_other: string | null
  department: string | null
  applicant_name: string | null
  doc_types: string[] | null
  doc_other: string | null
  hardest_task: string | null
  pc_count: string | null
  pc_env: string | null
}

const APPLICATION_COLUMNS =
  'user_id, pending_email, email_token_hash, email_sent_at, email_sent_count, verified_email, email_verified_at, submitted_at, optional_agreed_at, org_name, org_type, org_type_other, department, applicant_name, doc_types, doc_other, hardest_task, pc_count, pc_env'

/**
 * @함수명: isTrialGateOn
 * @설명: 이 회원에게 관문이 켜져 있는지 봅니다. 줄이 없으면 꺼짐입니다.
 *        조회가 실패하면 예외를 던집니다(「꺼짐」으로 오해해 관문을 건너뛰지 않게).
 */
export async function isTrialGateOn(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin.from('front_settings').select('value').eq('key', TRIAL_GATE_KEY).maybeSingle()
  if (error) throw new Error(`체험 관문 설정 조회 실패: ${error.message}`)
  const value = String(data?.value ?? '').trim()
  return value === 'on' || value === userId
}

/**
 * @함수명: fetchApplication
 * @설명: 회원의 체험 신청 기록을 읽습니다. 없으면 null, 조회 실패는 예외입니다.
 */
export async function fetchApplication(admin: SupabaseClient, userId: string): Promise<TrialApplication | null> {
  const { data, error } = await admin.from('trial_applications').select(APPLICATION_COLUMNS).eq('user_id', userId).maybeSingle()
  if (error) throw new Error(`체험 신청 조회 실패: ${error.message}`)
  return data as TrialApplication | null
}

/**
 * @함수명: confirmedEmailOf
 * @설명: 확인이 끝난 이메일을 돌려줍니다(소문자). 없으면 null입니다.
 *        계정에 「확인됨」 표시만 있고 실제로 확인한 기록이 없는 경우(이메일 확인이 꺼져 있던 때의 가입)를 거르려고
 *        로그인 수단(identities)의 email_verified도 함께 봅니다.
 *        네이버는 이메일 확인 여부를 알려 주지 않는데 우리 연결 코드(api/auth/naver/userinfo)가 늘 「확인됨」으로 적으므로 증거로 치지 않습니다.
 * @매개변수: user - auth.getUser()로 받은 회원 / app - 체험 신청 기록(없으면 null)
 */
export function confirmedEmailOf(user: User, app: TrialApplication | null): string | null {
  const email = (user.email ?? '').trim().toLowerCase()
  if (email && user.email_confirmed_at) {
    const proven = (user.identities ?? []).some((i) =>
      !NAVER.test(i.provider) && i.identity_data?.email_verified === true && String(i.identity_data.email ?? '').trim().toLowerCase() === email)
    if (proven) return email
  }
  return app?.email_verified_at ? app.verified_email : null
}

/** 관문 결과. missing은 아직 끝나지 않은 첫 단계 */
export type GateResult = { ok: true; email: string } | { ok: false; missing: 'email' | 'survey' }

/**
 * @함수명: checkTrialGate
 * @설명: 이메일 확인과 신청서가 모두 끝났는지 봅니다. 하나라도 없으면 키를 만들면 안 됩니다.
 *        「체험을 받은 적 없음」과 하루 상한은 lib/trial-issue의 claimTrial이 이어서 봅니다.
 */
export function checkTrialGate(user: User, app: TrialApplication | null): GateResult {
  const email = confirmedEmailOf(user, app)
  if (!email) return { ok: false, missing: 'email' }
  if (!app?.submitted_at) return { ok: false, missing: 'survey' }
  return { ok: true, email }
}
