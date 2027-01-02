'use server'

/**
 * @파일: app/trial/gate-actions.ts
 * @설명: 무료 체험 관문의 서버 기능 : 확인 메일 보내기, 이메일 확인, 설문 저장.
 *        회원 번호는 늘 로그인 정보에서 꺼낸다(화면이 보낸 회원 번호를 받지 않는다).
 *        관문이 꺼져 있으면 아무것도 저장하지 않는다.
 */

import { createHash, randomBytes } from 'node:crypto'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendEmail } from '@/lib/email'
import { getSiteUrl } from '@/lib/site'
import { confirmedEmailOf, fetchApplication, isTrialGateOn, type TrialApplication } from '@/lib/trial-gate'
import { findTrialFor } from '@/lib/trial-issue'
import { validateSurvey, type SurveyErrors } from '@/lib/trial-survey'

export type GateActionResult = { ok: true } | { ok: false; message: string; errors?: SurveyErrors }

const RESEND_SECONDS = 60
/** 한 회원이 하루(24시간) 동안 보낼 수 있는 확인 메일 수. 남의 주소로 메일을 쏟아 내지 못하게 한다 */
const MAX_SENDS_PER_DAY = 5
const LINK_VALID_MS = 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const RETRY = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/** 로그인한 회원과 신청 기록을 읽는다. 관문이 꺼져 있거나 로그인이 풀렸으면 이유를 돌려준다 */
async function openGate(): Promise<
  | { ok: true; user: User; admin: SupabaseClient; app: TrialApplication | null }
  | { ok: false; message: string }
> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: '로그인이 풀렸습니다. 다시 로그인해 주세요.' }
  const admin = createAdminClient()
  if (!(await isTrialGateOn(admin, user.id))) return { ok: false, message: '지금은 이 신청을 받지 않습니다.' }
  return { ok: true, user, admin, app: await fetchApplication(admin, user.id) }
}

/** 실패 이유는 서버 기록에만 남긴다(이메일과 이름은 적지 않는다) */
function failed(where: string, err: unknown): GateActionResult {
  console.error(`[trial-gate] ${where} 실패:`, (err instanceof Error ? err.message : String(err)).replace(/[^\s<>"]+@[^\s<>"]+/g, '(이메일)'))
  return { ok: false, message: RETRY }
}

/**
 * @함수명: sendTrialEmailLink
 * @설명: 넣은 주소로 확인 메일을 보냅니다. 다시 보내기는 60초 뒤, 하루 5번까지입니다.
 */
export async function sendTrialEmailLink(rawEmail: string): Promise<GateActionResult> {
  try {
    const gate = await openGate()
    if (!gate.ok) return gate
    const { user, admin, app } = gate
    const email = String(rawEmail ?? '').trim().toLowerCase()
    if (email.length > 254 || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email)) {
      return { ok: false, message: '이메일 주소를 다시 확인해 주세요.' }
    }
    if (confirmedEmailOf(user, app)) return { ok: false, message: '이메일 확인이 이미 끝났습니다. 화면을 새로 고쳐 주세요.' }

    const lastSent = app?.email_sent_at ? new Date(app.email_sent_at).getTime() : 0
    const sinceLast = Date.now() - lastSent
    if (sinceLast < RESEND_SECONDS * 1000) return { ok: false, message: '방금 보냈습니다. 1분 뒤에 다시 보낼 수 있습니다.' }
    // ponytail: 마지막 발송에서 24시간이 지나야 횟수가 0으로 돌아간다. 시각별 기록까지는 두지 않는다
    const sent = sinceLast < DAY_MS ? app?.email_sent_count ?? 0 : 0
    if (sent >= MAX_SENDS_PER_DAY) return { ok: false, message: '오늘은 더 보낼 수 없습니다. 내일 다시 시도해 주세요.' }

    const { error: rowErr } = await admin.from('trial_applications')
      .upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true })
    if (rowErr) throw new Error(rowErr.message)

    const token = randomBytes(32).toString('base64url')
    const patch = {
      pending_email: email, email_token_hash: hashToken(token),
      email_sent_at: new Date().toISOString(), email_sent_count: sent + 1, updated_at: new Date().toISOString(),
    }
    // 읽은 뒤 바뀌지 않았을 때만 쓴다. 동시에 여러 번 눌러도 메일은 한 통만 나간다
    const write = admin.from('trial_applications').update(patch).eq('user_id', user.id)
    const { data: done, error } = await (app?.email_sent_at ? write.eq('email_sent_at', app.email_sent_at) : write.is('email_sent_at', null)).select('user_id')
    if (error) throw new Error(error.message)
    if (!done?.length) return { ok: false, message: '방금 보냈습니다. 1분 뒤에 다시 보낼 수 있습니다.' }

    const url = `${getSiteUrl()}/trial/confirm?token=${token}`
    await sendEmail({
      to: email,
      subject: '[지니워크] 이메일을 확인해 주세요',
      html: `<div style="font-family:sans-serif;font-size:15px;line-height:1.7;color:#23272E;"><p>지니워크 무료 체험 신청을 위한 확인 메일입니다.</p><p><a href="${url}" style="display:inline-block;background:#1C3A6B;color:#ffffff;font-weight:700;padding:11px 22px;border-radius:8px;text-decoration:none;">이메일 확인하기</a></p><p>이 단추는 1시간 동안 쓸 수 있습니다. 신청하신 적이 없으면 이 메일을 지우셔도 됩니다.</p></div>`,
    })
    return { ok: true }
  } catch (err) {
    return failed('확인 메일', err)
  }
}

/**
 * @함수명: confirmTrialEmail
 * @설명: 메일의 단추로 들어온 회원의 이메일을 확인 처리합니다. 메일을 신청한 그 회원으로 로그인해야 합니다.
 */
export async function confirmTrialEmail(token: string): Promise<GateActionResult> {
  try {
    const gate = await openGate()
    if (!gate.ok) return gate
    const { user, admin, app } = gate
    const invalid = { ok: false as const, message: '확인할 수 없는 주소이거나 1시간이 지났습니다. 체험 신청 화면에서 메일을 다시 받아 주세요.' }
    if (!app?.pending_email || !app.email_sent_at || !app.email_token_hash) return invalid
    const hash = hashToken(String(token ?? ''))
    if (hash !== app.email_token_hash || Date.now() - new Date(app.email_sent_at).getTime() > LINK_VALID_MS) return invalid

    const now = new Date().toISOString()
    const { data: done, error } = await admin.from('trial_applications')
      .update({ verified_email: app.pending_email, email_verified_at: now, pending_email: null, email_token_hash: null, updated_at: now })
      .eq('user_id', user.id).eq('email_token_hash', hash).select('user_id')
    if (error) throw new Error(error.message)
    return done?.length ? { ok: true } : invalid
  } catch (err) {
    return failed('이메일 확인', err)
  }
}

/**
 * @함수명: saveTrialSurvey
 * @설명: 설문을 저장합니다. 회원 한 사람에 한 줄이고, 체험 키를 받기 전에는 고칠 수 있습니다.
 *        선택 동의가 없으면 선택 문항 칸은 비웁니다(전에 동의하고 낸 답도 함께 지워집니다).
 *        처음 낸 시각(submitted_at)은 고쳐도 그대로 둡니다(보유 기간 1년의 기준).
 *        저장과 「어디서 보셨나요?」 숫자 올리기는 DB 함수 submit_trial_survey(080)가 한 번에 합니다.
 *        ★ 고른 곳은 처음 낼 때 p_source로만 넘기고, p_answers나 로그에 넣지 않습니다.
 */
export async function saveTrialSurvey(raw: unknown): Promise<GateActionResult> {
  try {
    const gate = await openGate()
    if (!gate.ok) return gate
    const { user, admin, app } = gate
    const email = confirmedEmailOf(user, app)
    if (!email) return { ok: false, message: '이메일 확인을 먼저 끝내 주세요.' }

    const first = !app?.submitted_at
    const { value, errors } = validateSurvey(raw, first)
    if (Object.keys(errors).length > 0) return { ok: false, message: '빠진 곳을 확인해 주세요.', errors }
    if (await findTrialFor(user.id, email)) return { ok: false, message: '체험 키를 받은 뒤에는 고칠 수 없습니다.' }

    const now = new Date().toISOString()
    const { error } = await admin.rpc('submit_trial_survey', { p_user_id: user.id, p_source: first ? value.source : null, p_answers: {
      email,
      org_name: value.orgName, org_type: value.orgType, org_type_other: value.orgTypeOther || null,
      department: value.department || null, applicant_name: value.applicantName,
      doc_types: value.docTypes.length > 0 ? value.docTypes : null, doc_other: value.docOther || null, hardest_task: value.hardestTask || null,
      pc_count: value.pcCount || null, pc_env: value.pcEnv, feedback_agreed: true,
      privacy_agreed_at: now, optional_agreed_at: value.optionalAgreed ? now : null,
    } })
    if (error) throw new Error(error.message)
    return { ok: true }
  } catch (err) {
    return failed('설문 저장', err)
  }
}
