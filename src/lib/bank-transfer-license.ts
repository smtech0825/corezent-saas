/**
 * @파일: lib/bank-transfer-license.ts
 * @설명: 계좌이체 주문의 라이선스 자동 발급 — 관리자 [입금 확인] 한 번으로
 *        ① 주문을 결제 완료로 바꾸고(조건부 UPDATE라 두 번 눌러도 한 요청만 이긴다)
 *        ② 키를 만들어 ③ 본체 licenses(관리자·고객 대시보드)에 기록하고
 *        ④ 지니워크 라이선스 DB에 등록한 뒤 ⑤ 고객에게 안내 메일(가이드 PDF 첨부)을 보낸다.
 *        대상은 지니워크(등급이 있는 옵션)뿐이다(2026-12-07 대표 결정). 다른 제품·등급 없음 옵션은 상태만 바꾼다.
 *        ③이 실패하면 주문을 입금 대기로 되돌린다. 되돌리기마저 실패하면 주문 상세의
 *        [라이선스 발급하고 메일 보내기]로 마저 처리한다(결제 완료·키 0개도 화면에서 복구된다).
 *        ④가 실패하면 고객 메일을 보내지 않는다 — 인증 안 되는 키를 안내하지 않기 위해서다.
 *        서버 전용(SERVICE_ROLE·라이선스 DB 키 사용) — 클라이언트에서 import 금지.
 */

import { randomInt } from 'node:crypto'
import { after } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from './supabase/admin'
import { logNotification } from './notification-log'
import { notifyLicenseIssue } from './admin-notify'
import { maskSecretsInText } from './mask'
import { sendLicenseMail } from './license-mail'
import { TIER_NONE } from './license-tiers'
import { findLicenseByKey, insertLicense, isKnownTier, licenseClientFor, type Tier } from '@/app/api/license/_lib_supabase'

/** 발급 결과 — 실패는 status(HTTP)와 화면에 띄울 한국어 사유를 담는다 */
export type IssueResult =
  | { ok: true; issued: number; keyHeads: string[]; warnings: string[] }
  | { ok: false; status: number; error: string }

/** 발급에 필요한 주문 정보 한 묶음 */
interface OrderContext {
  orderId: string
  status: string
  paymentMethod: string
  quantity: number
  userId: string
  email: string
  userName: string
  productId: string
  productName: string
  optionLabel: string
  /** 지니워크 상품이고 옵션 등급이 '등급 없음'이 아님 = 자동 발급 대상 */
  issuable: boolean
  tier: Tier | null
  interval: string | null
  durationDays: number | null
}

/** 키에 쓰는 글자 — 헷갈리는 0·O·1·I는 뺀다(자체 시리얼과 같은 글자판) */
const KEY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** 한국 시각 = UTC + 9시간(서머타임 없음) */
const KST_MS = 9 * 3_600_000

/**
 * @함수명: newGenieWorkKey
 * @설명: 지니워크 키 한 개를 만든다. 형식은 대표님이 쓰시는 GW-XXXX-XXXX-XXXX(17자).
 *        키는 비밀값이라 Math.random이 아니라 암호학적 난수를 쓴다.
 */
export function newGenieWorkKey(): string {
  const seg = () => Array.from({ length: 4 }, () => KEY_CHARS[randomInt(KEY_CHARS.length)]).join('')
  return `GW-${seg()}-${seg()}-${seg()}`
}

/**
 * @함수명: addMonthsKst
 * @설명: 한국 달력 기준 n개월 뒤 같은 시각. 그 달에 그 날이 없으면 말일로 맞춘다(1/31 + 1개월 = 2/28·29).
 *        UTC 날짜로 계산하면 한국 시각 0~9시 확인분이 하루 앞 날짜로 셈해져 기간이 짧아진다.
 */
export function addMonthsKst(from: Date, n: number): Date {
  const r = new Date(from.getTime() + KST_MS)
  const day = r.getUTCDate()
  r.setUTCDate(1)
  r.setUTCMonth(r.getUTCMonth() + n)
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()
  r.setUTCDate(Math.min(day, last))
  return new Date(r.getTime() - KST_MS)
}

/**
 * @함수명: computeExpiry
 * @설명: 사용 기간 끝. 계좌이체는 자동 갱신이 없는 1회 결제라(결제 창 안내와 같다)
 *        월간 = 입금 확인 + 1개월, 연간 = + 1년, 기간제 단품 = + 상품 사용일수, 그 밖엔 기한 없음.
 */
export function computeExpiry(ctx: Pick<OrderContext, 'interval' | 'durationDays'>, from: Date): string | null {
  if (ctx.interval === 'annual') return addMonthsKst(from, 12).toISOString()
  if (ctx.interval === 'monthly') return addMonthsKst(from, 1).toISOString()
  if (ctx.durationDays && ctx.durationDays > 0) {
    return new Date(from.getTime() + ctx.durationDays * 86_400_000).toISOString()
  }
  return null
}

/**
 * @함수명: loadOrderContext
 * @설명: 주문·옵션·상품·구매자를 한 번에 읽어 발급에 필요한 값으로 정리한다.
 *        옵션·상품을 못 읽으면 던진다 — "지니워크가 아닌 줄 알고 상태만 바꾸는" 오판을 막는다.
 * @반환값: 정리된 묶음 또는 null(주문 없음)
 */
async function loadOrderContext(admin: SupabaseClient, orderId: string): Promise<OrderContext | null> {
  const { data: order, error: orderErr } = await admin
    .from('orders')
    .select('id, status, payment_method, quantity, user_id, depositor_email, product_price_id')
    .eq('id', orderId)
    .maybeSingle()
  if (orderErr) throw new Error(`주문 조회 실패: ${orderErr.message}`)
  if (!order) return null

  let price: Record<string, unknown> | null = null
  if (order.product_price_id) {
    const { data, error } = await admin
      .from('product_prices')
      .select('interval, license_tier, option_axis1_label, option_axis2_label, products(id, slug, name, license_duration_days)')
      .eq('id', order.product_price_id)
      .maybeSingle()
    if (error || !data) throw new Error(`옵션 조회 실패: ${error?.message ?? '옵션 행 없음'}`)
    price = data as Record<string, unknown>
  }
  const prodRaw = price?.products
  const product = (Array.isArray(prodRaw) ? prodRaw[0] : prodRaw) as
    | { id: string; slug: string | null; name: string | null; license_duration_days: number | null }
    | null
  if (price && !product) throw new Error('옵션에 연결된 상품을 읽지 못했습니다.')

  const [{ data: authUser }, { data: profile }] = await Promise.all([
    admin.auth.admin.getUserById(order.user_id as string),
    admin.from('profiles').select('name').eq('id', order.user_id).maybeSingle(),
  ])
  const rawTier = String(price?.license_tier ?? '').toLowerCase().trim()
  const isGenieWork = (product?.slug ?? '').toLowerCase().includes('geniework')

  return {
    orderId: order.id as string,
    status: order.status as string,
    paymentMethod: (order.payment_method as string) ?? 'card',
    quantity: Math.max(1, Math.min(100, Number(order.quantity) || 1)),
    userId: order.user_id as string,
    email: (authUser?.user?.email ?? (order.depositor_email as string | null) ?? '').trim(),
    userName: ((profile?.name as string | null) ?? '').trim(),
    productId: product?.id ?? '',
    productName: product?.name?.trim() || '지니워크',
    optionLabel: [price?.option_axis1_label, price?.option_axis2_label].filter(Boolean).join(' · '),
    issuable: isGenieWork && rawTier !== TIER_NONE,
    tier: isKnownTier(rawTier) ? rawTier : null,
    interval: (price?.interval as string | null) ?? null,
    durationDays: product?.license_duration_days ?? null,
  }
}

/**
 * @함수명: uniqueKeys
 * @설명: 본체 licenses와 지니워크 라이선스 DB 어디에도 없는 키를 n개 만든다(한 번에 묶어 조회).
 *        (등록 함수는 같은 키가 이미 있으면 조용히 넘어가므로, 겹치면 남의 키를 받게 된다 — 미리 막는다)
 */
async function uniqueKeys(admin: SupabaseClient, n: number): Promise<string[]> {
  const gw = licenseClientFor('geniework')
  let keys = Array.from({ length: n }, () => newGenieWorkKey())
  for (let round = 0; round < 5; round++) {
    const [core, app] = await Promise.all([
      admin.from('licenses').select('serial_key').in('serial_key', keys),
      gw.from('license_keys').select('license_key').in('license_key', keys),
    ])
    if (core.error || app.error) throw new Error(`키 중복 확인 실패: ${(core.error ?? app.error)?.message}`)
    const taken = new Set([
      ...(core.data ?? []).map((r) => r.serial_key as string),
      ...(app.data ?? []).map((r) => r.license_key as string),
    ])
    const seen = new Set<string>()
    let clean = true
    keys = keys.map((k) => {
      if (taken.has(k) || seen.has(k)) { clean = false; return newGenieWorkKey() }
      seen.add(k)
      return k
    })
    if (clean) return keys
  }
  throw new Error('겹치지 않는 키를 만들지 못했습니다.')
}

/**
 * @함수명: registerInGenieWorkDb
 * @설명: 키들을 지니워크 라이선스 DB에 등록한다(이미 있는 키는 건너뜀 — 다시 보내기에도 안전).
 *        동시에 두 요청이 같은 키를 넣어 한쪽이 부딪혀도, 다시 읽어 있으면 성공으로 본다.
 *        이미 있던 키의 상태가 사이트와 다르면(꺼짐·등급·만료) 고치지 않고 경고만 돌려준다(관리자 회수를 되살리지 않기 위해).
 * @반환값: failed(등록 실패 키 앞 8자) · mismatched(상태가 다른 키 앞 8자)
 */
async function registerInGenieWorkDb(
  ctx: OrderContext, keys: { key: string; expiresAt: string | null }[],
): Promise<{ failed: string[]; mismatched: string[] }> {
  const failed: string[] = []
  const mismatched: string[] = []
  for (const { key, expiresAt } of keys) {
    const existing = await findLicenseByKey(key, 'geniework').catch(() => null)
    if (existing) {
      const sameExpiry = (existing.expiresAt ? Date.parse(existing.expiresAt) : null) === (expiresAt ? Date.parse(expiresAt) : null)
      if (!existing.isActive || existing.tier !== ctx.tier || !sameExpiry) mismatched.push(key.slice(0, 8))
      continue
    }
    try {
      await insertLicense({
        licenseKey: key, tier: ctx.tier as Tier, buyerEmail: ctx.email,
        expiresAt, source: 'bank_transfer', product: 'geniework',
      })
    } catch (err) {
      if (await findLicenseByKey(key, 'geniework').catch(() => null)) continue  // 동시 등록 — 이미 들어가 있음
      failed.push(key.slice(0, 8))
      const reason = maskSecretsInText(String(err))
      after(async () => {
        const entry = {
          kind: 'webhook' as const, status: 'failure' as const, event: 'license_key_store_failed',
          target: ctx.orderId,
          error: `계좌이체 지니워크 키(${key.slice(0, 8)}…) 앱 DB 등록 실패 — 고객 메일은 보내지 않았습니다. `
               + `주문 상세의 [라이선스 메일 다시 보내기]를 누르면 다시 등록하고 메일을 보냅니다. 사유: ${reason}`,
        }
        await logNotification(entry)
        await notifyLicenseIssue({ event: entry.event, orderId: `계좌이체 ${ctx.orderId.slice(0, 8).toUpperCase()}`, detail: entry.error })
      })
    }
  }
  return { failed, mismatched }
}

/**
 * @함수명: finishDelivery
 * @설명: ④ 앱 DB 등록 → (모두 성공했을 때만) ⑤ 고객 메일. 경고 문장 목록을 돌려준다.
 */
async function finishDelivery(ctx: OrderContext, rows: { key: string; expiresAt: string | null }[]): Promise<string[]> {
  const warnings: string[] = []
  const { failed, mismatched } = await registerInGenieWorkDb(ctx, rows)
  if (mismatched.length) {
    warnings.push(`앱 DB의 키 상태가 사이트와 다릅니다(${mismatched.join(', ')}… — 꺼짐·등급·만료 중 하나). 관리자 → 라이선스에서 확인해 주세요.`)
  }
  if (failed.length) {
    warnings.push(`앱 라이선스 DB 등록 실패(${failed.join(', ')}…) — 인증이 안 되는 키라 고객 메일은 보내지 않았습니다. 주문 상세의 [라이선스 메일 다시 보내기]를 눌러 주세요.`)
    return warnings
  }
  if (!ctx.email) {
    warnings.push('구매자 이메일을 찾지 못해 안내 메일을 보내지 못했습니다.')
    return warnings
  }
  try {
    const { attachmentsMissing } = await sendLicenseMail({
      to: ctx.email, userName: ctx.userName, productId: ctx.productId, productName: ctx.productName,
      optionLabel: ctx.optionLabel, keys: rows.map((r) => r.key), expiresAt: rows[0]?.expiresAt ?? null, orderId: ctx.orderId,
    })
    if (attachmentsMissing) warnings.push('안내 메일은 보냈지만 가이드 PDF를 첨부하지 못했습니다.')
  } catch (err) {
    console.error('[bank-transfer-license] 안내 메일 실패:', maskSecretsInText(String(err)))
    warnings.push('안내 메일 발송에 실패했습니다. 주문 상세의 [라이선스 메일 다시 보내기]로 다시 보내 주세요.')
  }
  return warnings
}

/**
 * @함수명: issueKeys
 * @설명: 이 주문의 키를 만들어 본체 licenses에 기록한다. 이미 기록된 키가 있으면 새로 만들지 않고 그것을 쓴다
 *        (응답 유실로 기록만 남은 경우 다시 눌러도 키가 두 벌 생기지 않게 — 웹훅 createLicense와 같은 규칙).
 */
async function issueKeys(admin: SupabaseClient, ctx: OrderContext, from: Date): Promise<{ key: string; expiresAt: string | null }[]> {
  const { data: existing, error: exErr } = await admin
    .from('licenses').select('serial_key, expires_at, status').eq('order_id', ctx.orderId)
  if (exErr) throw new Error(`기존 라이선스 확인 실패: ${exErr.message}`)
  if (existing && existing.length > 0) {
    return existing.filter((r) => r.status === 'active')
      .map((r) => ({ key: r.serial_key as string, expiresAt: (r.expires_at as string | null) ?? null }))
  }
  const expiresAt = computeExpiry(ctx, from)
  const keys = await uniqueKeys(admin, ctx.quantity)
  const { error } = await admin.from('licenses').insert(keys.map((k) => ({
    user_id: ctx.userId, order_id: ctx.orderId, product_id: ctx.productId,
    serial_key: k, status: 'active', expires_at: expiresAt,
  })))
  if (error) throw new Error(`라이선스 기록 실패: ${error.message}`)
  return keys.map((key) => ({ key, expiresAt }))
}

/**
 * @함수명: confirmDepositAndIssue
 * @설명: [입금 확인] — 상태 전환 + (지니워크면) 발급·등록·메일까지 한 번에 처리한다.
 * @매개변수: orderId - 내부 주문 id
 * @반환값: IssueResult
 */
export async function confirmDepositAndIssue(orderId: string): Promise<IssueResult> {
  const admin = createAdminClient()
  let ctx: OrderContext | null
  try {
    ctx = await loadOrderContext(admin, orderId)
  } catch (err) {
    console.error('[bank-transfer-license] 주문 정보 조회 실패:', maskSecretsInText(String(err)))
    return { ok: false, status: 500, error: '주문 정보를 읽지 못해 처리하지 않았습니다(상태도 그대로입니다). 잠시 후 다시 눌러 주세요.' }
  }
  if (!ctx) return { ok: false, status: 404, error: '주문을 찾을 수 없습니다.' }
  if (ctx.paymentMethod !== 'bank_transfer' || ctx.status !== 'pending_deposit') {
    return { ok: false, status: 400, error: '입금 대기 상태의 계좌이체 주문이 아닙니다.' }
  }
  // 발급할 수 없는 지니워크 주문은 상태를 바꾸기 전에 멈춘다(결제 완료인데 키가 없는 상태를 만들지 않는다)
  if (ctx.issuable && (!ctx.tier || !ctx.email || !ctx.productId)) {
    return { ok: false, status: 400, error: '이 주문의 옵션에 라이선스 등급(대수)이 없거나 구매자 이메일이 없어 발급할 수 없습니다. 상태는 바꾸지 않았습니다.' }
  }

  // ① 한 요청만 이기는 상태 전환
  const confirmedAt = new Date()
  const { data: claimed, error: claimErr } = await admin
    .from('orders')
    .update({ status: 'paid', deposit_confirmed_at: confirmedAt.toISOString() })
    .eq('id', orderId)
    .eq('status', 'pending_deposit')
    .select('id')
  if (claimErr) return { ok: false, status: 500, error: '확인 처리에 실패했습니다.' }
  if (!claimed || claimed.length === 0) return { ok: false, status: 409, error: '이미 처리된 주문입니다. 화면을 새로고침해 주세요.' }

  if (!ctx.issuable) return { ok: true, issued: 0, keyHeads: [], warnings: [] }

  // ② 키 생성 + ③ 본체 licenses 기록 — 실패하면 입금 대기로 되돌린다
  let rows: { key: string; expiresAt: string | null }[]
  try {
    rows = await issueKeys(admin, ctx, confirmedAt)
  } catch (err) {
    console.error('[bank-transfer-license] 키 기록 실패 — 입금 대기로 되돌림:', maskSecretsInText(String(err)))
    const { data: reverted } = await admin.from('orders')
      .update({ status: 'pending_deposit', deposit_confirmed_at: null })
      .eq('id', orderId).eq('status', 'paid').eq('deposit_confirmed_at', confirmedAt.toISOString())
      .select('id')
    return reverted && reverted.length > 0
      ? { ok: false, status: 500, error: '라이선스를 만들지 못해 주문을 입금 대기로 되돌렸습니다. 잠시 후 다시 눌러 주세요.' }
      : { ok: false, status: 500, error: '결제 완료로 바뀌었지만 라이선스를 만들지 못했습니다. 주문 상세의 [라이선스 발급하고 메일 보내기]를 눌러 주세요.' }
  }

  if (rows.length === 0) {
    return { ok: true, issued: 0, keyHeads: [], warnings: ['이 주문에 남은 라이선스가 회수된 것뿐이라 새로 만들지도, 메일을 보내지도 않았습니다.'] }
  }
  const warnings = await finishDelivery(ctx, rows)
  return { ok: true, issued: rows.length, keyHeads: rows.map((r) => r.key.slice(0, 8)), warnings }
}

/**
 * @함수명: resendBankTransferLicense
 * @설명: [라이선스 메일 다시 보내기] — 이 주문의 사용 중 키를 앱 DB에 빠짐없이 등록하고 메일을 다시 보낸다.
 *        키가 하나도 기록되지 않은 주문(발급 중 끊긴 경우)이면 이때 새로 만든다. 회수된 키만 있으면 거부한다.
 * @매개변수: orderId - 내부 주문 id
 * @반환값: IssueResult
 */
export async function resendBankTransferLicense(orderId: string): Promise<IssueResult> {
  const admin = createAdminClient()
  let ctx: OrderContext | null
  try {
    ctx = await loadOrderContext(admin, orderId)
  } catch (err) {
    console.error('[bank-transfer-license] 주문 정보 조회 실패:', maskSecretsInText(String(err)))
    return { ok: false, status: 500, error: '주문 정보를 읽지 못했습니다. 잠시 후 다시 눌러 주세요.' }
  }
  if (!ctx) return { ok: false, status: 404, error: '주문을 찾을 수 없습니다.' }
  if (ctx.paymentMethod !== 'bank_transfer' || ctx.status !== 'paid' || !ctx.issuable || !ctx.tier || !ctx.productId) {
    return { ok: false, status: 400, error: '결제 완료된 지니워크 계좌이체 주문만 처리할 수 있습니다.' }
  }
  let rows: { key: string; expiresAt: string | null }[]
  try {
    rows = await issueKeys(admin, ctx, new Date())
  } catch (err) {
    console.error('[bank-transfer-license] 다시 보내기 키 확인 실패:', maskSecretsInText(String(err)))
    return { ok: false, status: 500, error: '라이선스를 확인하거나 만들지 못했습니다. 잠시 후 다시 눌러 주세요.' }
  }
  if (rows.length === 0) return { ok: false, status: 400, error: '이 주문의 라이선스가 모두 회수(또는 만료)돼 보낼 키가 없습니다.' }

  const warnings = await finishDelivery(ctx, rows)
  return { ok: true, issued: rows.length, keyHeads: rows.map((r) => r.key.slice(0, 8)), warnings }
}
