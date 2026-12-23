'use server'

/**
 * @파일: app/trial/actions.ts
 * @설명: 무료 체험 화면의 [체험 키 받기] 서버 기능(2026-12-14 수정계획 2-4).
 *        로그인·메일 확인·켜짐(관리자 설정의 체험 주소가 /trial)을 서버에서 다시 확인한 뒤 lib/trial-issue로 발급한다.
 *        체험 관문(lib/trial-gate, front_settings.trial_gate)이 켜져 있으면 이메일 확인과 신청서도 확인한다.
 *        메일·관리자 알림은 응답 뒤(after)에 보낸다 — 실패해도 키는 이미 화면에 나와 있다.
 */

import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { fetchTrialApplyUrl, fetchTrialDailyCap, TRIAL_PAGE_PATH } from '@/lib/trial'
import { claimTrial, findTrialFor, type TrialKey } from '@/lib/trial-issue'
import { checkTrialGate, fetchApplication, isTrialGateOn } from '@/lib/trial-gate'
import { kstToday } from '@/app/admin/gw-keys/_lib/keyRules'
import { sendTrialMail } from '@/lib/license-mail'
import { notifyTrialCapReached, notifyTrialMailSent } from '@/lib/admin-notify'

/** 화면에 돌려줄 결과 — fresh=true면 방금 만든 키 */
export type ClaimView =
  | { status: 'ok'; trial: TrialKey; fresh: boolean }
  | { status: 'sold_out' }
  | { status: 'error'; message: string }

/** 관문에서 아직 끝나지 않은 단계의 안내 */
const GATE_MESSAGE = {
  email: '이메일 확인을 먼저 끝내 주세요.',
  survey: '체험 신청서를 먼저 써 주세요.',
} as const

/**
 * @함수명: claimTrialKey
 * @설명: 로그인한 회원에게 체험 키를 한 번만 줍니다. 이미 받았으면 그 키를 돌려줍니다.
 * @반환값: ClaimView
 */
export async function claimTrialKey(): Promise<ClaimView> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { status: 'error', message: '로그인이 풀렸습니다. 다시 로그인해 주세요.' }

  const admin = createAdminClient()
  let email = (user.email ?? '').trim().toLowerCase()
  let gateOn: boolean
  try {
    gateOn = await isTrialGateOn(admin, user.id)
    if (gateOn) {
      const gate = checkTrialGate(user, await fetchApplication(admin, user.id))
      if (!gate.ok) return { status: 'error', message: GATE_MESSAGE[gate.missing] }
      // 이 회원이 받은 키는 claimTrial이 돌려준다. 확인하지 않은 가입 이메일로 나간 키가 따로 있으면
      // 본인 것인지 알 수 없으므로 키를 보이지도, 새로 만들지도 않는다
      if (email && email !== gate.email && !(await findTrialFor(user.id, gate.email)) && await findTrialFor(user.id, email)) {
        return { status: 'error', message: '가입하신 이메일로 받은 체험 키가 이미 있습니다. 고객지원으로 문의해 주세요.' }
      }
      email = gate.email
    }
  } catch (err) {
    console.error('[trial] 체험 관문 확인 실패:', err instanceof Error ? err.message : String(err))
    return { status: 'error', message: '확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }
  }
  if (!gateOn && (!email || !user.email_confirmed_at)) {
    return { status: 'error', message: '메일 확인이 끝난 계정만 체험 키를 받을 수 있습니다.' }
  }
  // 관리자가 체험 주소를 설문 등으로 되돌렸으면 바로 발급은 꺼진 것이다
  if ((await fetchTrialApplyUrl(admin)) !== TRIAL_PAGE_PATH) {
    return { status: 'error', message: '지금은 이 화면에서 체험 키를 드리지 않습니다.' }
  }

  const cap = await fetchTrialDailyCap(admin)
  const day = kstToday()
  const res = await claimTrial(user.id, email, cap, gateOn)
  if (res.status === 'issued') {
    const { key, expiresAt } = res.trial
    if (gateOn) {
      const { error } = await admin.from('trial_applications').update({ key_issued_at: new Date().toISOString() }).eq('user_id', user.id)
      if (error) console.error('[trial] 신청 기록에 발급 표시 실패(키는 나감):', error.message)
    }
    after(async () => {
      try {
        await sendTrialMail({ to: email, key, expiresAt })
        // 보낸 뒤에만 대표님께 알린다(2026-12-23 요청) — 보내기가 실패하면 아래로 빠져 알리지 않는다
        await notifyTrialMailSent({ email, expiresAt })
      } catch (err) {
        console.error('[trial] 체험 키 메일 실패(키는 화면에 나옴):', err instanceof Error ? err.message : String(err))
      }
      // 오늘 마지막 키가 나갔을 때 하루 한 번 알린다
      if (res.capReached) await notifyTrialCapReached(cap, day)
    })
    return { status: 'ok', trial: res.trial, fresh: true }
  }
  if (res.status === 'already') return { status: 'ok', trial: res.trial, fresh: false }
  if (res.status === 'sold_out') {
    // 동시에 받아 간 분들 때문에 마지막 키에서 못 알렸을 때를 위해 여기서도 부른다(하루 한 번만 간다)
    after(() => notifyTrialCapReached(cap, day))
    return { status: 'sold_out' }
  }
  return { status: 'error', message: res.reason }
}
