/**
 * @파일: lib/bank-transfer-license.ts
 * @설명: 계좌이체 주문의 라이선스 자동 발급 — 관리자 [입금 확인] 한 번으로
 *        ① 주문을 결제 완료로 바꾸고(조건부 UPDATE라 두 번 눌러도 한 요청만 이긴다)
 *        ② 키를 만들어 ③ 본체 licenses(관리자·고객 대시보드)에 기록하고
 *        ④ 지니워크 라이선스 DB에 등록한 뒤 ⑤ 고객에게 안내 메일(가이드 PDF 첨부)을 보낸다.
 *        대상은 지니워크뿐이다(2026-12-07 대표 결정). 다른 제품은 예전처럼 상태만 바꾼다.
 *        ③이 실패하면 주문을 입금 대기로 되돌린다(아무것도 안 만들어진 상태라 다시 누르면 된다).
 *        ④·⑤가 실패하면 되돌리지 않고 경고로 알린다 — 주문 상세의 [라이선스 메일 다시 보내기]로 마저 처리.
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
import { findLicenseByKey, insertLicense, isKnownTier, type Tier } from '@/app/api/license/_lib_supabase'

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
  isGenieWork: boolean
  tier: Tier | null
  interval: string | null
  durationDays: number | null
}

/** 키에 쓰는 글자 — 헷갈리는 0·O·1·I는 뺀다(자체 시리얼과 같은 글자판) */
const KEY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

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
 * @함수명: addMonths
 * @설명: n개월 뒤 같은 날·같은 시각. 그 달에 그 날이 없으면 말일로 맞춘다(1/31 + 1개월 = 2/28·29).
 */
export function addMonths(from: Date, n: number): Date {
  const r = new Date(from)
  const day = r.getUTCDate()
  r.setUTCDate(1)
  r.setUTCMonth(r.getUTCMonth() + n)
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()
  r.setUTCDate(Math.min(day, last))
  return r
}

/**
 * @함수명: computeExpiry
 * @설명: 사용 기간 끝. 계좌이체는 자동 갱신이 없는 1회 결제라(결제 창 안내와 같다)
 *        월간 = 입금 확인일 + 1개월, 연간 = + 1년, 기간제 단품 = + 상품 사용일수, 그 밖엔 기한 없음.
 */
export function computeExpiry(ctx: Pick<OrderContext, 'interval' | 'durationDays'>, from: Date): string | null {
  if (ctx.interval === 'annual') return addMonths(from, 12).toISOString()
  if (ctx.interval === 'monthly') return addMonths(from, 1).toISOString()
  if (ctx.durationDays && ctx.durationDays > 0) {
    return new Date(from.getTime() + ctx.durationDays * 86_400_000).toISOString()
  }
  return null
}

/**
 * @함수명: loadOrderContext
 * @설명: 주문·옵션·상품·구매자를 한 번에 읽어 발급에 필요한 값으로 정리한다.
 * @반환값: 정리된 묶음 또는 null(주문 없음)
 */
async function loadOrderContext(admin: SupabaseClient, orderId: string): Promise<OrderContext | null> {
  const { data: order } = await admin
    .from('orders')
    .select('id, status, payment_method, quantity, user_id, depositor_email, product_price_id')
    .eq('id', orderId)
    .maybeSingle()
  if (!order) return null

  const { data: price } = order.product_price_id
    ? await admin
        .from('product_prices')
        .select('interval, license_tier, option_axis1_label, option_axis2_label, products(id, slug, name, license_duration_days)')
        .eq('id', order.product_price_id)
        .maybeSingle()
    : { data: null }
  const prodRaw = (price as Record<string, unknown> | null)?.products
  const product = (Array.isArray(prodRaw) ? prodRaw[0] : prodRaw) as
    | { id: string; slug: string | null; name: string | null; license_duration_days: number | null }
    | null

  const [{ data: authUser }, { data: profile }] = await Promise.all([
    admin.auth.admin.getUserById(order.user_id as string),
    admin.from('profiles').select('name').eq('id', order.user_id).maybeSingle(),
  ])
  const rawTier = String(price?.license_tier ?? '').toLowerCase().trim()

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
    isGenieWork: (product?.slug ?? '').toLowerCase().includes('geniework'),
    tier: isKnownTier(rawTier) ? rawTier : null,
    interval: (price?.interval as string | null) ?? null,
    durationDays: product?.license_duration_days ?? null,
  }
}

/**
 * @함수명: uniqueKeys
 * @설명: 본체 licenses와 지니워크 라이선스 DB 어디에도 없는 키를 n개 만든다.
 *        (등록 함수는 같은 키가 이미 있으면 조용히 넘어가므로, 겹치면 남의 키를 받게 된다 — 미리 막는다)
 */
async function uniqueKeys(admin: SupabaseClient, n: number): Promise<string[]> {
  const keys: string[] = []
  while (keys.length < n) {
    const k = newGenieWorkKey()
    if (keys.includes(k)) continue
    const { data: dup } = await admin.from('licenses').select('id').eq('serial_key', k).maybeSingle()
    if (dup) continue
    if (await findLicenseByKey(k, 'geniework')) continue
    keys.push(k)
  }
  return keys
}

/**
 * @함수명: registerInGenieWorkDb
 * @설명: 키들을 지니워크 라이선스 DB에 등록한다(이미 있는 키는 건너뜀 — 다시 보내기에도 안전).
 *        실패한 키는 기록·관리자 알림을 남기고 앞 8자 목록으로 돌려준다.
 */
async function registerInGenieWorkDb(ctx: OrderContext, keys: string[], expiresAt: string | null): Promise<string[]> {
  const failed: string[] = []
  for (const key of keys) {
    try {
      if (await findLicenseByKey(key, 'geniework')) continue
      await insertLicense({
        licenseKey: key, tier: ctx.tier as Tier, buyerEmail: ctx.email,
        expiresAt, source: 'bank_transfer', product: 'geniework',
      })
    } catch (err) {
      failed.push(key.slice(0, 8))
      const reason = maskSecretsInText(String(err))
      after(async () => {
        const entry = {
          kind: 'webhook' as const, status: 'failure' as const, event: 'license_key_store_failed',
          target: `order:${ctx.orderId}`,
          error: `계좌이체 지니워크 키(${key.slice(0, 8)}…) 앱 DB 등록 실패 — 고객이 앱에서 인증할 수 없습니다. `
               + `주문 상세의 [라이선스 메일 다시 보내기]를 누르면 다시 등록합니다. 사유: ${reason}`,
        }
        await logNotification(entry)
        await notifyLicenseIssue({ event: entry.event, orderId: entry.target, detail: entry.error })
      })
    }
  }
  return failed
}

/**
 * @함수명: mailKeys
 * @설명: 고객 안내 메일을 보내고, 실패하면 경고 문장을 돌려준다(메일 실패가 발급을 되돌리지 않는다).
 */
async function mailKeys(ctx: OrderContext, keys: string[], expiresAt: string | null): Promise<string | null> {
  if (!ctx.email) return '구매자 이메일을 찾지 못해 안내 메일을 보내지 못했습니다.'
  try {
    const { attachmentsMissing } = await sendLicenseMail({
      to: ctx.email, userName: ctx.userName, productId: ctx.productId, productName: ctx.productName,
      optionLabel: ctx.optionLabel, keys, expiresAt, orderId: ctx.orderId,
    })
    return attachmentsMissing ? '안내 메일은 보냈지만 가이드 PDF를 첨부하지 못했습니다.' : null
  } catch (err) {
    console.error('[bank-transfer-license] 안내 메일 실패:', maskSecretsInText(String(err)))
    return '안내 메일 발송에 실패했습니다. [라이선스 메일 다시 보내기]로 다시 보내 주세요.'
  }
}

/**
 * @함수명: confirmDepositAndIssue
 * @설명: [입금 확인] — 상태 전환 + (지니워크면) 발급·등록·메일까지 한 번에 처리한다.
 * @매개변수: orderId - 내부 주문 id
 * @반환값: IssueResult
 */
export async function confirmDepositAndIssue(orderId: string): Promise<IssueResult> {
  const admin = createAdminClient()
  const ctx = await loadOrderContext(admin, orderId)
  if (!ctx) return { ok: false, status: 404, error: '주문을 찾을 수 없습니다.' }
  if (ctx.paymentMethod !== 'bank_transfer' || ctx.status !== 'pending_deposit') {
    return { ok: false, status: 400, error: '입금 대기 상태의 계좌이체 주문이 아닙니다.' }
  }
  // 발급할 수 없는 지니워크 주문은 상태를 바꾸기 전에 멈춘다(결제 완료인데 키가 없는 상태를 만들지 않는다)
  if (ctx.isGenieWork && (!ctx.tier || !ctx.email || !ctx.productId)) {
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

  if (!ctx.isGenieWork) return { ok: true, issued: 0, keyHeads: [], warnings: [] }

  // ② 키 생성 + ③ 본체 licenses 기록 — 실패하면 입금 대기로 되돌린다
  const expiresAt = computeExpiry(ctx, confirmedAt)
  let keys: string[]
  try {
    keys = await uniqueKeys(admin, ctx.quantity)
    const { error: licErr } = await admin.from('licenses').insert(keys.map((k) => ({
      user_id: ctx.userId, order_id: ctx.orderId, product_id: ctx.productId,
      serial_key: k, status: 'active', expires_at: expiresAt,
    })))
    if (licErr) throw new Error(licErr.message)
  } catch (err) {
    console.error('[bank-transfer-license] 키 기록 실패 — 입금 대기로 되돌림:', maskSecretsInText(String(err)))
    await admin.from('orders')
      .update({ status: 'pending_deposit', deposit_confirmed_at: null })
      .eq('id', orderId).eq('status', 'paid').eq('deposit_confirmed_at', confirmedAt.toISOString())
    return { ok: false, status: 500, error: '라이선스를 만들지 못해 주문을 입금 대기로 되돌렸습니다. 잠시 후 다시 눌러 주세요.' }
  }

  // ④ 앱 DB 등록 + ⑤ 안내 메일 — 실패해도 되돌리지 않고 경고로 알린다
  const warnings: string[] = []
  const failed = await registerInGenieWorkDb(ctx, keys, expiresAt)
  if (failed.length) warnings.push(`앱 라이선스 DB 등록 실패(${failed.join(', ')}…) — 고객이 아직 인증할 수 없습니다. [라이선스 메일 다시 보내기]를 눌러 주세요.`)
  const mailWarn = await mailKeys(ctx, keys, expiresAt)
  if (mailWarn) warnings.push(mailWarn)

  return { ok: true, issued: keys.length, keyHeads: keys.map((k) => k.slice(0, 8)), warnings }
}

/**
 * @함수명: resendBankTransferLicense
 * @설명: [라이선스 메일 다시 보내기] — 이 주문에 이미 만든 키를 앱 DB에 빠짐없이 등록하고 메일을 다시 보낸다.
 *        새 키는 만들지 않는다(직접 처리한 옛 주문에 키가 새로 생기지 않게).
 * @매개변수: orderId - 내부 주문 id
 * @반환값: IssueResult
 */
export async function resendBankTransferLicense(orderId: string): Promise<IssueResult> {
  const admin = createAdminClient()
  const ctx = await loadOrderContext(admin, orderId)
  if (!ctx) return { ok: false, status: 404, error: '주문을 찾을 수 없습니다.' }
  if (ctx.paymentMethod !== 'bank_transfer' || ctx.status !== 'paid' || !ctx.isGenieWork || !ctx.tier) {
    return { ok: false, status: 400, error: '결제 완료된 지니워크 계좌이체 주문만 다시 보낼 수 있습니다.' }
  }
  const { data: rows } = await admin
    .from('licenses').select('serial_key, expires_at').eq('order_id', orderId).eq('status', 'active')
  const keys = (rows ?? []).map((r) => r.serial_key as string)
  if (keys.length === 0) return { ok: false, status: 400, error: '이 주문에 발급된 사용 중 라이선스가 없습니다.' }
  const expiresAt = (rows?.[0]?.expires_at as string | null) ?? null

  const warnings: string[] = []
  const failed = await registerInGenieWorkDb(ctx, keys, expiresAt)
  if (failed.length) warnings.push(`앱 라이선스 DB 등록이 또 실패했습니다(${failed.join(', ')}…).`)
  const mailWarn = await mailKeys(ctx, keys, expiresAt)
  if (mailWarn) warnings.push(mailWarn)
  return { ok: true, issued: keys.length, keyHeads: keys.map((k) => k.slice(0, 8)), warnings }
}
