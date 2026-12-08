'use server'

/**
 * @파일: admin/gw-keys/actions.ts
 * @설명: 개인 라이선스(앱 DB license_keys) 추가·수정 서버 기능 — 대량 발급, 한 줄 수정, 등록 PC 초기화.
 *        ★ 쓰는 곳은 지니워크 라이선스 전용 DB다. 표 구조는 바꾸지 않고 값만 넣고 고친다.
 *        ★ 사이트 구매로 만들어진 키(본체 licenses에 같은 키가 있음)는 중지·다시 사용과 만료일을
 *          본체에도 맞춘다 — 본체의 '회수됨' 표시가 결제 웹훅이 키를 되살리지 못하게 막는 표시다.
 *        ★ 카드 구독 키·기관 키의 만료일과 PC 수는 여기서 바꾸지 않는다(_lib/keyContext.ts).
 *        모든 추가·수정은 작업 기록에 남긴다(키는 앞 8자만).
 */

import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { createAdminClient } from '@/lib/supabase/admin'
import { newGenieWorkKey } from '@/lib/bank-transfer-license'
import { maskSecret } from '@/lib/mask'
import { gwClient, logLicenseAction, parseRowId, GW_ENV_MISSING, KEY_COLUMNS, type KeyRow } from './_lib/gwDb'
import { loadKeyContext, termsLockOf } from './_lib/keyContext'
import {
  pcTier, tierPcCount, kstEndOfDayIso, kstYmd, kstToday, addMonthsYmd, EMAIL_RE, PLAN_VALUES,
} from './_lib/keyRules'

/** 한 번에 만들 수 있는 개수 */
const MAX_BULK = 100

/** 실패 결과 한 줄 만들기 */
const fail = (reason: string) => ({ status: 'failed' as const, reason })

/** 메일 칸 확인 — 비우면 null, 형식이 틀리면 undefined */
function parseEmail(raw: string): string | null | undefined {
  const s = String(raw ?? '').trim()
  if (s === '') return null
  return s.length <= 254 && EMAIL_RE.test(s) ? s : undefined
}

// ─── 대량 발급 ───────────────────────────────────────────────────────────────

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
 * @함수명: bulkIssueKeys
 * @설명: 개인 라이선스 키를 1~100개 한 번에 만듭니다. 한 문장으로 넣으므로 전부 들어가거나
 *        하나도 들어가지 않습니다. 키는 암호학적 난수(GW-XXXX-XXXX-XXXX)입니다.
 * @반환값: ok(만든 키 목록) / forbidden / failed(한국어 사유)
 */
export async function bulkIssueKeys(input: BulkKeyInput): Promise<AdminActionResult<BulkKeyResult>> {
  const denied = await guardAdmin()
  if (denied) return denied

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

  await logLicenseAction('license.app_bulk_issue', `${count}건`, {
    count, tier, expires_at: expiresAt, plan: input.plan || null, has_email: email !== null,
    keys: keys.map((k) => maskSecret(k, 8)),
  })
  return { status: 'ok', created: { keys, tier, expiresAt } }
}

// ─── 한 줄 수정 ──────────────────────────────────────────────────────────────

export interface KeyPatch {
  email: string
  /** PC 수(1~9999) — 잠긴 키면 무시 */ pc: string
  /** 만료 — 없음(기한 없음) / 날짜. 잠긴 키면 무시 */ expiryMode: 'none' | 'date'
  expiryDate: string
  isActive: boolean
  plan: string
}

export interface KeyUpdateResult { changed: string[]; warnings: string[] }

/**
 * @함수명: updateKey
 * @설명: 라이선스 한 줄의 값을 바꿉니다. 실제로 바뀐 칸만 씁니다.
 *        중지·다시 사용은 사이트 구매 키일 때 본체를 먼저 바꿉니다(되살림 방지 표시가 먼저 서야 한다).
 *        같은 값으로 다시 저장해도 결과가 같으므로, 중간에 실패하면 다시 저장하면 맞춰집니다.
 * @매개변수: id - license_keys.id / patch - 화면 입력
 * @반환값: ok(바뀐 칸·경고) / forbidden / failed
 */
export async function updateKey(id: number, patch: KeyPatch): Promise<AdminActionResult<KeyUpdateResult>> {
  const denied = await guardAdmin()
  if (denied) return denied
  const rowId = parseRowId(id)
  if (!rowId) return fail('대상을 찾지 못했습니다.')
  const gw = gwClient()
  if (!gw) return fail(GW_ENV_MISSING)

  const { data: found, error: readErr } = await gw.from('license_keys').select(KEY_COLUMNS).eq('id', rowId).maybeSingle()
  if (readErr) return dbFailure('라이선스 조회', readErr)
  if (!found) return fail('라이선스를 찾지 못했습니다. 목록을 새로 고쳐 주세요.')
  const row = found as unknown as KeyRow

  const ctx = await loadKeyContext(gw, row.license_key)
  if (!ctx) return fail('이 키의 연결 상태(기관·구독)를 확인하지 못해 저장하지 않았습니다. 잠시 후 다시 시도해 주세요.')
  const lock = termsLockOf(ctx, row.ls_order_id)
  if (typeof patch.isActive !== 'boolean') return fail('사용 여부 값이 올바르지 않습니다.')

  const email = parseEmail(patch.email)
  if (email === undefined) return fail('구매자 메일 형식이 맞지 않습니다.')
  if (!(PLAN_VALUES as readonly string[]).includes(patch.plan)) return fail('결제 주기 값이 올바르지 않습니다.')

  const changes: Record<string, unknown> = {}
  const log: Record<string, { from: unknown; to: unknown }> = {}
  const put = (col: string, from: unknown, to: unknown) => { changes[col] = to; log[col] = { from, to } }

  // 기관 키의 메일은 기관 화면이 담당자 메일로 맞춘다 — 여기서 바꾸면 다음 기관 저장 때 되돌아간다
  if (lock !== 'org' && email !== (row.buyer_email ?? null)) put('buyer_email', row.buyer_email, email)
  if ((patch.plan || null) !== (row.plan ?? null)) put('plan', row.plan, patch.plan || null)
  if (patch.isActive !== row.is_active) put('is_active', row.is_active, patch.isActive)

  if (!lock) {
    // PC 수가 원래 비어 있는 키(결제 대기)는 비워 둔 채로 메일·결제 주기만 고칠 수 있다
    if (!(row.tier === null && String(patch.pc ?? '').trim() === '')) {
      const tier = pcTier(patch.pc)
      if (!tier) return fail('PC 수는 1~9,999 사이 정수로 넣어 주세요.')
      if (tier !== row.tier) put('tier', row.tier, tier)
    }

    // 날짜를 그대로 둔 채 저장하면 만료 시각을 건드리지 않는다(결제 시각 그대로인 값을 밤 12시로 밀지 않게)
    if (patch.expiryMode === 'none') {
      if (row.expires_at !== null) put('expires_at', row.expires_at, null)
    } else {
      const iso = kstEndOfDayIso(patch.expiryDate)
      if (!iso) return fail('만료일을 날짜로 골라 주세요.')
      if (patch.expiryDate !== kstYmd(row.expires_at)) put('expires_at', row.expires_at, iso)
    }
  }

  // 결제 대기 중이라 PC 수가 비어 있는 키를 켜면 기한 없는 무료 키가 된다 — 막는다
  const finalTier = (changes.tier as string | undefined) ?? row.tier
  if (changes.is_active === true && tierPcCount(finalTier) === null) {
    return fail('PC 수가 비어 있는 키(결제 대기 중)는 다시 사용으로 바꿀 수 없습니다.')
  }

  // 중지해 둔 동안에는 결제사 갱신이 만료일을 늘리지 않는다(되살림 방지). 그래서 구독 키를
  // 다시 켤 때는 구독의 현재 결제 기간 끝으로 만료일을 맞춘다 — 안 그러면 켜도 만료 상태다
  const msOf = (iso: string | null) => (iso ? new Date(iso).getTime() : null)
  if (changes.is_active === true && lock === 'sub' && ctx.subPeriodEnd && row.expires_at
    && (msOf(ctx.subPeriodEnd) ?? 0) > (msOf(row.expires_at) ?? 0)) {
    put('expires_at', row.expires_at, ctx.subPeriodEnd)
  }

  // 사이트(본체) 만료일을 앱 값에 맞춰야 하는지 — 앱은 이미 바뀌었고 본체만 실패했던 경우도
  // 다시 저장하면 맞춰지도록, "이번에 바꿨는지"가 아니라 "두 값이 다른지"로 판단한다
  const finalExpiry = 'expires_at' in changes ? (changes.expires_at as string | null) : row.expires_at
  const mirrorExpiry = ctx.site !== null && (!lock || 'expires_at' in changes) && msOf(finalExpiry) !== msOf(ctx.site.expiresAt)

  const warnings: string[] = []
  if (Object.keys(changes).length === 0 && !mirrorExpiry) return { status: 'ok', created: { changed: [], warnings } }
  // 결제사 키인데 사이트 줄을 못 찾으면 회수 표시를 세울 곳이 없다 — 숨기지 않고 알린다
  if (changes.is_active === false && !ctx.site && row.ls_order_id) {
    warnings.push('사이트 주문과의 연결을 찾지 못한 키입니다. 구독 키라면 다음 결제 때 다시 켜질 수 있으니, 결제사(레몬스퀴지)에서 구독 상태를 확인해 주세요.')
  }

  // ① 중지·다시 사용 — 사이트 구매 키면 본체를 먼저 맞춘다
  const site = createAdminClient()
  let siteStatusChanged = false
  if ('is_active' in changes && ctx.site) {
    const next = patch.isActive ? 'active' : 'revoked'
    const needs = patch.isActive ? ctx.site.status === 'revoked' : ctx.site.status !== 'revoked'
    if (needs) {
      const { error } = await site.from('licenses').update({ status: next }).eq('id', ctx.site.licenseId)
      if (error) return dbFailure('사이트 라이선스 상태 변경', error)
      siteStatusChanged = true
    }
  }

  // ② 앱 DB — 바뀐 칸만 한 문장으로. 바뀐 줄이 정확히 1개인지 확인한다
  if (Object.keys(changes).length > 0) {
    const { data: done, error: writeErr } = await gw.from('license_keys').update(changes).eq('id', rowId).select('id')
    if (writeErr || (done ?? []).length !== 1) {
      // 본체 상태는 이미 바뀌었을 수 있다 — 두 곳이 어긋난 채 남지 않게 꼭 다시 저장하도록 알린다
      const tail = siteStatusChanged ? ' ⚠ 사이트 쪽 상태는 이미 바뀌었습니다. 반드시 같은 값으로 다시 저장해 주세요.' : ''
      const code = (writeErr as { code?: string } | null)?.code
      if (code === '23514') return fail(`앱 DB 제약에 걸렸습니다. PC 수(1~9,999)와 결제 주기 값을 확인해 주세요.${tail}`)
      console.error('[gw-keys] 수정 실패:', writeErr?.message ?? '바뀐 줄 없음')
      return fail(`앱 DB에 저장하지 못했습니다. 잠시 후 같은 값으로 다시 저장해 주세요.${tail}`)
    }
  }

  // ③ 만료일 — 사이트 구매 키면 본체에도 같은 값(고객 화면·안내 메일이 본체 값을 본다)
  if (mirrorExpiry && ctx.site) {
    log['licenses.expires_at'] = { from: ctx.site.expiresAt, to: finalExpiry }
    const { error } = await site.from('licenses').update({ expires_at: finalExpiry }).eq('id', ctx.site.licenseId)
    if (error) {
      console.error('[gw-keys] 본체 만료일 맞추기 실패:', error.message)
      warnings.push('앱에는 반영됐지만 고객 화면의 만료일은 바꾸지 못했습니다. 같은 값으로 다시 저장해 주세요.')
    }
  }

  await logLicenseAction('license.app_update', maskSecret(row.license_key, 8), {
    changes: log, site_linked: ctx.site !== null, ...(warnings.length ? { warnings } : {}),
  })
  const changed = Object.keys(changes)
  if (mirrorExpiry && !changed.includes('expires_at')) changed.push('사이트 쪽 만료일')
  return { status: 'ok', created: { changed, warnings } }
}

// ─── 등록 PC 초기화 ──────────────────────────────────────────────────────────

/**
 * @함수명: resetKeyHwids
 * @설명: 이 키에 등록된 PC를 전부 지웁니다. 관리자가 직접 지우는 것이라 고객의 초기화 횟수는
 *        쓰지 않습니다. 평생 누적 대수 기록(license_event_log)은 그대로 남습니다.
 * @반환값: ok(지운 대수)
 */
export async function resetKeyHwids(id: number): Promise<AdminActionResult<{ removed: number }>> {
  const denied = await guardAdmin()
  if (denied) return denied
  const rowId = parseRowId(id)
  if (!rowId) return fail('대상을 찾지 못했습니다.')
  const gw = gwClient()
  if (!gw) return fail(GW_ENV_MISSING)

  const { data: row, error: readErr } = await gw.from('license_keys').select('license_key').eq('id', rowId).maybeSingle()
  if (readErr) return dbFailure('라이선스 조회', readErr)
  if (!row) return fail('라이선스를 찾지 못했습니다. 목록을 새로 고쳐 주세요.')
  const key = row.license_key as string

  const { data: gone, error } = await gw.from('hwid_mapping').delete().eq('license_key', key).select('hwid')
  if (error) return dbFailure('등록 PC 초기화', error)
  const removed = (gone ?? []).length

  await logLicenseAction('license.app_hwid_reset', maskSecret(key, 8), { removed })
  return { status: 'ok', created: { removed } }
}
