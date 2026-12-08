'use server'

/**
 * @파일: admin/gw-keys/new/actions.ts
 * @설명: 개인 라이선스(앱 DB license_keys) 대량 발급 서버 기능 — 1~100개를 한 번에 만든다.
 *        ★ 쓰는 곳은 지니워크 라이선스 전용 DB다. 표 구조는 바꾸지 않고 값만 넣는다.
 *        ★ 같은 발급 요청이 두 번 오면 두 번째는 거부한다(응답을 못 받은 채 다시 눌러 키가
 *          두 벌 생기는 것을 막는다) — 화면이 요청마다 번호를 붙이고, 그 번호를 작업 기록에서 찾는다.
 *        발급은 작업 기록에 남긴다(키는 앞 8자만).
 */

import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { createAdminClient } from '@/lib/supabase/admin'
import { newGenieWorkKey } from '@/lib/bank-transfer-license'
import { maskSecret } from '@/lib/mask'
import { gwClient, logLicenseAction, GW_ENV_MISSING } from '../_lib/gwDb'
import { pcTier, kstEndOfDayIso, kstToday, addMonthsYmd, parseEmail, PLAN_VALUES } from '../_lib/keyRules'

/** 한 번에 만들 수 있는 개수 */
const MAX_BULK = 100
/** 작업 기록의 동작 코드 */
const LOG_ACTION = 'license.app_bulk_issue'
/** 화면이 붙이는 요청 번호(crypto.randomUUID) 형식 */
const REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** 실패 결과 한 줄 만들기 */
const fail = (reason: string) => ({ status: 'failed' as const, reason })

export interface BulkKeyInput {
  /** 개수(1~100) */ count: string
  /** PC 수(1~9999) */ pc: string
  /** 만료 방식 — 없음 / 날짜 지정 / 오늘부터 N개월 */ expiryMode: 'none' | 'date' | 'months'
  expiryDate: string
  months: string
  /** 구매자 메일(선택 — 전체에 같은 값) */ email: string
  /** 결제 주기(선택) */ plan: string
}

export interface BulkKeyResult { keys: string[]; tier: string; expiresAt: string | null }

/**
 * @함수명: alreadyIssued
 * @설명: 이 요청 번호로 이미 발급한 기록이 있는지 작업 기록에서 찾습니다.
 *        기록을 읽지 못하면 막지 않고 진행합니다(확인 실패가 정상 발급을 막지 않게).
 * @반환값: 이미 발급했으면 그때의 개수, 아니면 null
 */
async function alreadyIssued(requestId: string): Promise<number | null> {
  // ponytail: 기록은 발급 뒤에 남으므로, 첫 요청이 아직 처리 중일 때(1초 안팎) 다시 누르면 못 막는다.
  //           그 틈까지 막으려면 요청 번호에 유일 제약이 있는 표가 필요하다(표 구조 변경 — 지금은 하지 않음).
  const { data, error } = await createAdminClient()
    .from('admin_activity_log').select('detail').eq('action', LOG_ACTION).eq('detail->>request_id', requestId).limit(1)
  if (error) {
    console.error('[gw-keys] 발급 요청 번호 확인 실패(막지 않고 진행):', error.message)
    return null
  }
  const hit = (data ?? [])[0] as { detail: { count?: number } | null } | undefined
  return hit ? Number(hit.detail?.count ?? 0) : null
}

/**
 * @함수명: bulkIssueKeys
 * @설명: 개인 라이선스 키를 1~100개 한 번에 만듭니다. 한 문장으로 넣으므로 전부 들어가거나
 *        하나도 들어가지 않습니다. 키는 암호학적 난수(GW-XXXX-XXXX-XXXX)입니다.
 * @매개변수: input - 화면 입력 / requestId - 화면이 발급 한 번마다 새로 만드는 번호(같은 번호는 한 번만 처리)
 * @반환값: ok(만든 키 목록) / forbidden / failed(한국어 사유)
 */
export async function bulkIssueKeys(input: BulkKeyInput, requestId: string): Promise<AdminActionResult<BulkKeyResult>> {
  const denied = await guardAdmin()
  if (denied) return denied
  if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) return fail('요청 번호가 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.')

  const count = Number(String(input.count ?? '').trim())
  if (!Number.isInteger(count) || count < 1 || count > MAX_BULK) return fail(`개수는 1~${MAX_BULK} 사이 정수로 넣어 주세요.`)
  const tier = pcTier(input.pc)
  if (!tier) return fail('PC 수는 1~9,999 사이 정수로 넣어 주세요.')
  const email = parseEmail(input.email)
  if (email === undefined) return fail('구매자 메일 형식이 맞지 않습니다.')
  if (!(PLAN_VALUES as readonly string[]).includes(input.plan)) return fail('결제 주기 값이 올바르지 않습니다.')

  let expiresAt: string | null = null
  if (input.expiryMode === 'date') {
    expiresAt = kstEndOfDayIso(input.expiryDate)
    if (!expiresAt) return fail('만료일을 날짜로 골라 주세요.')
  } else if (input.expiryMode === 'months') {
    const months = Number(String(input.months ?? '').trim())
    if (!Number.isInteger(months) || months < 1 || months > 120) return fail('개월 수는 1~120 사이 정수로 넣어 주세요.')
    expiresAt = kstEndOfDayIso(addMonthsYmd(kstToday(), months))
  } else if (input.expiryMode !== 'none') {
    return fail('만료 방식을 골라 주세요.')
  }
  // 이미 지난 날짜로 새 키를 만드는 것은 실수다(만들자마자 만료)
  if (expiresAt && new Date(expiresAt).getTime() < Date.now()) return fail('만료일이 이미 지났습니다. 오늘 이후 날짜로 골라 주세요.')

  const gw = gwClient()
  if (!gw) return fail(GW_ENV_MISSING)

  // 같은 요청이 이미 처리됐으면 다시 만들지 않는다 — 응답만 못 받은 것이다
  const before = await alreadyIssued(requestId)
  if (before !== null) {
    return fail(`이 발급 요청은 이미 처리됐습니다(${before}개 발급됨). 개인 라이선스 목록 맨 위에서 방금 만든 키를 확인해 주세요. 더 만들려면 화면을 새로 고친 뒤 발급해 주세요.`)
  }

  // 겹치는 키가 나오면(확률은 사실상 0) 전부 새로 뽑아 한 번만 다시 넣는다 — 최종 방어는 DB 유일 제약
  let keys: string[] = []
  for (let attempt = 0; attempt < 2; attempt++) {
    const set = new Set<string>()
    while (set.size < count) set.add(newGenieWorkKey())
    keys = [...set]
    const rows = keys.map((k) => ({
      license_key: k, tier, source: 'manual', buyer_email: email, expires_at: expiresAt,
      is_active: true, product: 'geniework', plan: input.plan || null,
    }))
    const { data, error } = await gw.from('license_keys').insert(rows).select('license_key')
    if (!error && (data ?? []).length === count) break
    if (error && (error as { code?: string }).code === '23505' && attempt === 0) continue

    // 응답이 끊겼어도 실제로는 들어갔을 수 있다 — 다시 읽어 전부 있으면 성공으로 본다(키를 잃지 않게)
    const { data: after, error: afterErr } = await gw.from('license_keys').select('license_key').in('license_key', keys)
    if (!afterErr && (after ?? []).length === count) break
    // 다시 읽지 못했거나 일부만 보이면 "실패"라고 단정하지 않는다 — 다시 누르면 키가 두 벌 생긴다
    if (afterErr || (after ?? []).length > 0) {
      console.error('[gw-keys] 대량 발급 결과 확인 불가:', afterErr?.message ?? `${(after ?? []).length} / ${count}`)
      return fail('발급 결과를 확인하지 못했습니다. 다시 누르기 전에 목록에서 방금 시각으로 만들어진 키가 있는지 먼저 봐 주세요.')
    }
    return dbFailure('개인 라이선스 발급', error)
  }

  await logLicenseAction(LOG_ACTION, `${count}건`, {
    count, tier, expires_at: expiresAt, plan: input.plan || null, has_email: email !== null,
    keys: keys.map((k) => maskSecret(k, 8)), request_id: requestId,
  })
  return { status: 'ok', created: { keys, tier, expiresAt } }
}
