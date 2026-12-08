/**
 * @파일: app/api/webhooks/lemonsqueezy/route.ts
 * @설명: Lemon Squeezy 웹훅 핸들러
 *        주문/구독 이벤트를 수신하여 DB(orders, licenses, subscriptions)에 동기화합니다.
 *
 * 처리하는 이벤트:
 *   - order_created              → orders + licenses 생성 (수량 N 주문 → 라이선스 N개)
 *   - subscription_created       → subscriptions 생성
 *   - subscription_updated       → 구독 상태/만료일 업데이트 + license.expires_at 동기화
 *   - subscription_cancelled     → 취소 처리 (라이선스는 결제 기간 끝까지 유지)
 *   - subscription_expired       → 만료 처리 + license expired
 *   - subscription_payment_success → 갱신(renewal) 결제 성공 → 추천 커미션 반복 적립
 *   - subscription_payment_failed → 결제 실패 → license expired + Sheets 중지
 *   - subscription_payment_refunded → 갱신 결제 환불 → 추천 커미션 반전
 *   - subscription_paused/unpaused → 일시정지/해제
 *   - order_refunded             → 환불 처리 + 주문 커미션 반전
 *
 * 추천 커미션(Wave 4): order_created=첫 결제 적립, subscription_payment_success(renewal)=반복 적립,
 *   order_refunded/subscription_payment_refunded=반전. 적립/반전은 스키마-누락 관용 없음(affiliate-commission.ts).
 */

import { NextRequest, NextResponse, after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  verifyLSWebhook,
  generateSerialKey,
  fetchLsLicenseKeys,
  fetchLsLicenseKeysForOrder,
  type LSWebhookPayload,
  type LSOrderAttributes,
  type LSSubscriptionAttributes,
  type LSLicenseKeyAttributes,
  type LSSubscriptionInvoiceAttributes,
} from '@/lib/lemonsqueezy'
import { accrueCommission, reverseCommissionsBySource } from '@/lib/affiliate-commission'
import { logNotification } from '@/lib/notification-log'
import { sendEmail, orderConfirmationEmailHtml } from '@/lib/email'
import { maskSecret, maskSecretsInText } from '@/lib/mask'
import { appendLicenseRow, updateLicenseExpiry, updateLicenseStatus } from '@/lib/sheets'
import { notifyNewOrder, notifyLicenseIssue } from '@/lib/admin-notify'
import { formatMoney, fromProviderAmount, toMinorUnits } from '@/lib/money'
import { logSystemActivity } from '@/lib/adminActivityLog'
import { isKnownTier } from '@/lib/license-tiers'
import {
  findLicenseInAnyDb as supaFindLicenseInAnyDb,
  insertLicense as supaInsertLicense,
  upsertLicenseForOrder as supaUpsertLicenseForOrder,
  applyLsKeyForOrder as supaApplyLsKeyForOrder,
  updateLicenseExpiry as supaUpdateLicenseExpiry,
  updateLicenseTier as supaUpdateLicenseTier,
  setLicenseActive as supaSetLicenseActive,
  type Tier as SupaTier,
} from '../../license/_lib_supabase'

export const runtime = 'nodejs'

// ─── Supabase 라이선스 제품 식별 헬퍼 (slug 기반 — 표시명과 무관) ─────────────
// 분기 출처 = product.slug = {family}_{tier}_{interval} (예: geniework_1pc_monthly).
// slug는 NOT NULL UNIQUE 안정 식별자(002:9)라 상품명을 한국어로 바꿔도 불변.
// (로직은 기존 name 파싱과 동일 — 토큰 포함 검사. 출처만 name→slug.)
//   - slug에 "geniestock" 포함 → 'geniestock' (tier: lite/pro/max)
//   - slug에 "geniework"  포함 → 'geniework'  (tier: 1pc/3pc/5pc/10pc)
//   - 그 외(geniepost 등) → null → Google Sheets 경로 (절대 수정 금지)
//   - slug에 토큰이 없는 비표준 값이면 기존과 동일하게 null로 폴백.

function isSupabaseProduct(slug: string | null | undefined): 'geniestock' | 'geniework' | null {
  const s = (slug ?? '').toLowerCase()
  if (s.includes('geniestock')) return 'geniestock'
  if (s.includes('geniework'))  return 'geniework'
  return null
}

function tierFromProductName(slug: string | null | undefined): SupaTier | null {
  const s = (slug ?? '').toLowerCase()
  if (s.includes('max'))  return 'max'
  if (s.includes('pro'))  return 'pro'
  if (s.includes('lite')) return 'lite'
  return null
}

function tierFromGenieWork(slug: string | null | undefined): SupaTier | null {
  const s = (slug ?? '').toLowerCase()
  // 10pc 먼저 검사 (1pc 부분 일치 회피)
  if (s.includes('10pc')) return '10pc'
  if (s.includes('5pc'))  return '5pc'
  if (s.includes('3pc'))  return '3pc'
  if (s.includes('1pc'))  return '1pc'
  return null
}

/**
 * @함수명: normalizeTier
 * @설명: product_prices.license_tier(옵션 행 tier) 값을 유효한 SupaTier로 정규화한다.
 *        v2 표준 옵션 구조에서 tier의 1순위 출처. 유효하지 않으면 null을 반환해
 *        호출측이 기존 slug 파싱으로 fallback하게 한다(기존 상품 회귀 방지).
 * @매개변수: value - product_prices.license_tier 값(임의 입력)
 * @반환값: 유효 tier('1pc'|'3pc'|'5pc'|'10pc'|'lite'|'pro'|'max') 또는 null
 */
function normalizeTier(value: unknown): SupaTier | null {
  const s = String(value ?? '').toLowerCase().trim()
  // 목록은 lib/license-tiers.ts 한 곳에서만 정의한다(여기 사본이 마지막이었다).
  // '해당 없음'(none)은 발급 대상이 아니라 여기서 null이 된다 — 의도한 동작이다.
  return isKnownTier(s) ? (s as SupaTier) : null
}

/**
 * @함수명: fetchLicenseTier
 * @설명: 옵션 행(product_prices)의 license_tier를 best-effort로 읽는다.
 *        040 마이그레이션 미적용(컬럼 부재) 시 조회가 에러나면 null을 반환해
 *        웹훅이 기존 slug 파싱 tier로 안전하게 fallback하도록 한다(결제 흐름 불변).
 * @매개변수: productPriceId - 옵션 가격 행 id (없으면 null)
 * @반환값: license_tier 문자열 또는 null
 */
async function fetchLicenseTier(productPriceId: string | null | undefined): Promise<string | null> {
  if (!productPriceId) return null
  const admin = createAdminClient()
  const res = await admin
    .from('product_prices')
    .select('license_tier')
    .eq('id', productPriceId)
    .maybeSingle()
  if (res.error) return null   // 컬럼 미존재(040 미적용) 등 → slug fallback
  return (res.data?.license_tier as string) ?? null
}

/**
 * @함수명: normalizeQuantity
 * @설명: LS 웹훅의 수량 필드를 정규화합니다 — 누락·비수치·1 미만은 1로,
 *        외부 입력이므로 상한(100)으로 방어합니다. (UI는 10까지만 허용)
 * @매개변수: raw - first_order_item.quantity / first_subscription_item.quantity
 * @반환값: 1~100 정수
 */
function normalizeQuantity(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n)) return 1
  return Math.max(1, Math.min(100, Math.floor(n)))
}

// ─── 웹훅 실패 관리자 알림 ────────────────────────────────────────────────────

/** 같은 종류의 실패로 메일을 다시 보내기까지의 최소 간격(분). LS 재전송 폭주(83초에 39건)를 1통으로 묶는다. */
const WEBHOOK_ALERT_WINDOW_MIN = 30

/** 메일 본문에 값을 넣기 전 HTML 특수문자를 무해화한다. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * @함수명: reportLicenseIssue
 * @설명: 라이선스 발급 누락(수동 발급 필요)을 notification_logs에 남기고 관리자 메일도 보낸다.
 *        둘 다 after() 안에서 돌아 발급 경로를 붙잡지 않으며, 어느 쪽도 예외를 올리지 않는다.
 * @매개변수: entry - logNotification 입력과 같은 형태(kind·status·event·target·error)
 */
function reportLicenseIssue(entry: Parameters<typeof logNotification>[0]): void {
  after(async () => {
    await logNotification(entry)
    await notifyLicenseIssue({ event: entry.event ?? 'license_issue', orderId: entry.target ?? null, detail: entry.error ?? '' })
  })
}

/**
 * @함수명: notifyWebhookFailure
 * @설명: 결제 웹훅 처리가 실패했을 때 관리자에게 메일로 알린다.
 *        수신 주소는 front_settings.support_email에서 읽는다(코드에 박지 않는다).
 *        같은 이벤트 종류로 최근 WEBHOOK_ALERT_WINDOW_MIN분 안에 이미 메일을 보냈으면 건너뛴다
 *        — LS가 실패한 웹훅을 초 단위로 재전송하므로 그대로 두면 메일이 수십 통 간다.
 *        어떤 실패도 예외로 올리지 않는다: 알림 때문에 결제 처리가 막히면 안 된다.
 * @매개변수: eventName - LS 이벤트 종류 / dataId - 관련 주문·구독 식별자 / err - 발생한 오류
 * @반환값: 없음(항상 정상 종료)
 */
async function notifyWebhookFailure(
  eventName: string | undefined,
  dataId: string | null,
  err: unknown,
): Promise<void> {
  try {
    const admin = createAdminClient()
    // 중복 방지 기준에 주문 식별자를 포함한다. 이벤트 종류만으로 묶으면 다른 주문이 같은
    // 종류로 실패했을 때 두 번째 알림이 통째로 사라져 진짜 사고를 놓친다.
    // 식별자를 알 수 없는 실패는 서로 구분할 방법이 없으므로 한 묶음('식별자 없음')으로 다룬다
    // — 매번 다른 제목을 만들면 폭주 방지가 사라지기 때문이다.
    const subjectKey = dataId ?? '식별자 없음'
    const subject = `[CoreZent] 결제 웹훅 실패 — ${eventName ?? 'unknown'} (${subjectKey})`

    // 수신 주소: 설정에 없으면 알림을 건너뛰되 그 사실을 남긴다.
    const { data: setting } = await admin
      .from('front_settings')
      .select('value')
      .eq('key', 'support_email')
      .maybeSingle()
    const to = (setting?.value ?? '').trim()
    if (!to) {
      console.warn('[LS Webhook] 실패 알림 건너뜀 — front_settings.support_email 미설정')
      return
    }

    // 폭주 방지: 같은 제목으로 최근에 보낸 기록이 있으면 재발송하지 않는다.
    // sendEmail이 성공·실패 모두 notification_logs(kind='email', event=제목)에 남기므로
    // SMTP가 계속 실패하는 상황에서도 매 재전송마다 시도하지 않는다.
    const since = new Date(Date.now() - WEBHOOK_ALERT_WINDOW_MIN * 60_000).toISOString()
    const { data: recent } = await admin
      .from('notification_logs')
      .select('id')
      .eq('kind', 'email')
      .eq('event', subject)
      .gte('created_at', since)
      .limit(1)
    if (recent && recent.length > 0) {
      console.log(`[LS Webhook] 실패 알림 생략(${WEBHOOK_ALERT_WINDOW_MIN}분 내 발송 이력 있음): ${subject}`)
      return
    }

    // 본문에는 원인 파악에 필요한 최소 정보만 넣는다. 전체 페이로드·비밀값은 넣지 않는다.
    // DB 중복키 오류 메시지에는 라이선스 키 값이 그대로 들어오므로 값만 가려서 내보낸다.
    const message = maskSecretsInText(String(err)).slice(0, 500)
    const html = `<!DOCTYPE html><html lang="ko"><body style="font-family:Arial,sans-serif;color:#23272E;">
  <h2 style="margin:0 0 16px;font-size:18px;">결제 웹훅 처리 실패</h2>
  <table cellpadding="6" style="border-collapse:collapse;font-size:14px;">
    <tr><td style="color:#565C66;">이벤트 종류</td><td><strong>${escapeHtml(eventName ?? 'unknown')}</strong></td></tr>
    <tr><td style="color:#565C66;">실패 시각</td><td>${new Date().toISOString()}</td></tr>
    <tr><td style="color:#565C66;">관련 식별자</td><td>${escapeHtml(dataId ?? '없음')}</td></tr>
    <tr><td style="color:#565C66;">오류 메시지</td><td>${escapeHtml(message)}</td></tr>
  </table>
  <p style="margin:16px 0 0;font-size:13px;color:#565C66;">
    관리자 → 모니터링 로그에서 전체 기록을 확인하세요.
    같은 종류의 실패는 ${WEBHOOK_ALERT_WINDOW_MIN}분에 한 통만 발송됩니다.
  </p>
</body></html>`

    await sendEmail({ to, subject, html })
    console.log(`[LS Webhook] 실패 알림 메일 발송: ${subject}`)
  } catch (notifyErr) {
    // 알림 실패는 삼킨다 — 웹훅 본 흐름(응답 코드·재전송 판단)에 영향을 주지 않는다.
    // 객체째 찍으면 알림 본문(=원래 오류 메시지)까지 딸려 들어오므로 같은 기준으로 가린다.
    console.error('[LS Webhook] 실패 알림 발송 중 오류(무시):', maskSecretsInText(String(notifyErr)))
  }
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const signature = req.headers.get('x-signature') ?? ''

  if (!verifyLSWebhook(rawBody, signature)) {
    console.error('[LS Webhook] 서명 검증 실패')
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let payload: LSWebhookPayload
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const eventName = payload.meta?.event_name
  console.log(`[LS Webhook] 이벤트 수신: ${eventName}`)

  try {
    switch (eventName) {
      case 'order_created':
        await handleOrderCreated(payload)
        break
      case 'subscription_created':
        await handleSubscriptionCreated(payload)
        break
      case 'subscription_updated':
        await handleSubscriptionUpdated(payload)
        break
      case 'subscription_cancelled':
      case 'subscription_expired':
        await handleSubscriptionCancelled(payload)
        break
      case 'subscription_payment_success':
        await handleSubscriptionPaymentSuccess(payload)
        break
      case 'subscription_payment_failed':
        await handlePaymentFailed(payload)
        break
      case 'subscription_payment_refunded':
        await handleSubscriptionPaymentRefunded(payload)
        break
      case 'subscription_paused':
        await handleSubscriptionStatusChange(payload, 'paused')
        break
      case 'subscription_unpaused':
        await handleSubscriptionStatusChange(payload, 'active')
        break
      case 'order_refunded':
        await handleOrderRefunded(payload)
        break
      case 'license_key_created':
        await handleLicenseKeyCreated(payload)
        break
      default:
        console.log(`[LS Webhook] 처리하지 않는 이벤트: ${eventName}`)
    }
  } catch (err) {
    // 예외를 객체째 찍으면 그 안에 실린 값(요청·응답 본문 등)까지 남는다. 사유만 남기고 값은 가린다.
    console.error(`[LS Webhook] 이벤트 처리 중 오류 (event=${eventName}, data_id=${payload.data?.id ?? 'N/A'}):`, maskSecretsInText(String(err)))
    // 실패 기록(best-effort — 기록 실패해도 웹훅 응답/흐름 불변)
    await logNotification({
      kind:   'webhook',
      status: 'failure',
      event:  eventName ?? null,
      target: payload.data?.id ? String(payload.data.id) : null,
      // 관리자 로그 화면에 남는 값이라 메일과 같은 기준으로 가린다.
      error:  maskSecretsInText(String(err)),
    })
    // 관리자 메일 알림(best-effort — 발송 실패해도 아래 응답/재전송 흐름 불변)
    await notifyWebhookFailure(eventName, payload.data?.id ? String(payload.data.id) : null, err)
    // 500 반환 → LS 재전송 유도(부분 실패 삼킴 제거). 모든 주요 INSERT는 order_id/sub_id/order_id 기준
    // 멱등이라 재전송에 안전. 사용자 미존재·상품 미매칭 등 재시도로 해결 불가한 케이스는 핸들러가
    // throw 대신 return으로 정상 종료(200)하므로 여기에 도달하지 않는다(무한 재전송 방지).
    // 응답 본문도 외부(LS 대시보드)에 남으므로 같은 기준으로 가린다.
    return NextResponse.json({ received: false, error: maskSecretsInText(String(err)) }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}

// ─── 사용자 조회 ────────────────────────────────────────────────────────────

async function findUserId(
  customUserId: string | undefined,
  email: string,
): Promise<string | null> {
  const admin = createAdminClient()

  if (customUserId) {
    const { data } = await admin
      .from('profiles')
      .select('id')
      .eq('id', customUserId)
      .single()
    if (data) return data.id
  }

  const { data } = await admin.rpc('get_user_id_by_email', { p_email: email })
  return data ?? null
}

// ─── 구독 ID로 연결된 라이선스 목록 조회 (Sheets/라이선스 DB 동기화용) ─────────
// 수량 N 주문은 한 주문에 라이선스가 N개 — 전부 반환한다 (created_at 순).
// status도 함께 돌려준다 — 관리자가 회수·중지한 키(revoked)를 갱신 통지가 되살리지 않게 거르는 데 쓴다.

async function findLicensesByLsSubId(
  lsSubId: string,
): Promise<{ orderId: string; licenses: { licenseId: string; serialKey: string; status: string }[] } | null> {
  const admin = createAdminClient()
  const { data: sub } = await admin
    .from('subscriptions')
    .select('order_id')
    .eq('lemon_squeezy_subscription_id', lsSubId)
    .single()
  if (!sub?.order_id) return null

  const { data: lics } = await admin
    .from('licenses')
    .select('id, serial_key, status')
    .eq('order_id', sub.order_id)
    .order('created_at', { ascending: true })
  if (!lics || lics.length === 0) return null

  return {
    orderId: sub.order_id,
    licenses: lics.map((l) => ({
      licenseId: l.id as string, serialKey: l.serial_key as string, status: String(l.status ?? ''),
    })),
  }
}

// ─── 금액 단위 안전장치 ────────────────────────────────────────────────────

/** 067 컬럼(provider_raw_*) 존재 여부 — 인스턴스당 한 번만 확인하고 재사용 */
let providerRawColumnsReady: boolean | null = null

/**
 * @함수명: hasProviderRawColumns
 * @설명: orders에 결제사 원본 컬럼(067)이 있는지 한 번만 확인해 캐시합니다.
 *        없으면 그 컬럼을 빼고 저장해 마이그레이션 미적용 상태에서도 주문이 깨지지 않게 합니다.
 * @매개변수: admin - 서비스 롤 Supabase 클라이언트
 * @반환값: 컬럼이 있으면 true
 */
async function hasProviderRawColumns(admin: ReturnType<typeof createAdminClient>): Promise<boolean> {
  if (providerRawColumnsReady !== null) return providerRawColumnsReady
  const { error } = await admin.from('orders').select('provider_raw_amount').limit(1)
  if (!error) {
    providerRawColumnsReady = true
    return true
  }
  // "컬럼이 없다"는 판정만 캐시한다. 일시적인 네트워크·DB 오류까지 캐시하면 그 인스턴스가
  // 살아 있는 동안 원본값을 영영 기록하지 않게 되고, 067을 적용해도 되돌아오지 않는다.
  const missingColumn = error.code === '42703' || error.code === 'PGRST204'
  if (missingColumn) providerRawColumnsReady = false
  console.warn(
    `[LS Webhook] orders.provider_raw_* 확인 실패 — 이번 주문은 결제사 원본값을 기록하지 않습니다` +
      `${missingColumn ? '(마이그레이션 067 적용 필요)' : '(일시 오류로 보고 다음 주문에서 다시 확인)'}: ${error.message}`,
  )
  return false
}

/** 정가 대비 배율이 이 비율 안쪽이면 "그 배율"로 본다(환율·반올림 오차 흡수) */
const SCALE_TOLERANCE = 0.1

/** 두 값이 같은 자릿수 배율로 볼 만큼 가까운지 */
function isNear(value: number, target: number): boolean {
  return Math.abs(value - target) <= target * SCALE_TOLERANCE
}

/**
 * @함수명: warnIfAmountScaleLooksWrong
 * @설명: 결제사가 보낸 금액이 상품 정가와 100배(또는 1/100배) 어긋나 보이면 경고를 남깁니다.
 *        ⚠️ 값을 자동으로 고치지 않습니다 — 돈이 걸린 값이라 사람이 판단합니다.
 *        할인이 붙었거나 수량이 2개 이상인 주문은 정가와 단순 비교할 수 없어 검사에서 빼고,
 *        뺐다는 사실도 서버 기록에 남깁니다(조용히 건너뛰지 않습니다).
 * @매개변수: 주문·상품·금액 정보 한 벌
 * @반환값: 없음(항상 resolve — 기록 실패가 주문 처리를 막지 않는다)
 */
async function warnIfAmountScaleLooksWrong(input: {
  orderId: string
  lsOrderId: string
  currency: string
  receivedMinor: number
  listPriceMajor: number | null
  quantity: number
  discountMinor: number
  productPriceId: string | null
}): Promise<void> {
  const { orderId, lsOrderId, currency, receivedMinor, listPriceMajor, quantity, discountMinor } = input

  if (listPriceMajor == null || !Number.isFinite(listPriceMajor) || listPriceMajor <= 0) {
    console.warn(`[LS Webhook] 금액 단위 점검 제외(정가 미상): order=${lsOrderId} price_id=${input.productPriceId ?? '-'}`)
    return
  }
  if (quantity > 1 || discountMinor > 0) {
    console.warn(
      `[LS Webhook] 금액 단위 점검 제외(수량·할인 있음): order=${lsOrderId} quantity=${quantity} discount=${discountMinor}`,
    )
    return
  }

  const expectedMinor = toMinorUnits(listPriceMajor, currency)
  if (!expectedMinor || !Number.isFinite(receivedMinor) || receivedMinor <= 0) return

  const ratio = receivedMinor / expectedMinor
  const scale = isNear(ratio, 100) ? '100배 큼' : isNear(ratio, 0.01) ? '1/100배 작음' : null
  if (!scale) return

  const detail = {
    lsOrderId,
    currency,
    listPriceMajor,
    expectedMinor,
    receivedMinor,
    ratio: Math.round(ratio * 1000) / 1000,
    scale,
    note: '값은 그대로 저장했습니다. 저장 단위 규약을 확인한 뒤 사람이 판단하세요.',
  }
  console.error('[LS Webhook] 주문 금액 단위 경고:', JSON.stringify(detail))
  await logSystemActivity({
    action: 'order.amount_scale_warning',
    targetType: 'order',
    targetId: orderId,
    detail,
  })
}

// ─── order_created 핸들러 ──────────────────────────────────────────────────

async function handleOrderCreated(payload: LSWebhookPayload) {
  const attrs = payload.data.attributes as LSOrderAttributes
  const lsOrderId = String(payload.data.id)

  if (attrs.status !== 'paid') {
    console.log(`[LS Webhook] 주문 ${lsOrderId} 상태가 paid가 아님: ${attrs.status}`)
    return
  }

  const admin = createAdminClient()

  // 멱등/보강 판별: 이미 실금액(amount>0)이 채워진 주문이면 재전송 → 스킵.
  // subscription_created가 만든 스텁 주문(amount=0)이면 아래에서 실금액·옵션으로 보강(UPDATE).
  const { data: existingOrder } = await admin
    .from('orders')
    .select('id, amount')
    .eq('lemon_squeezy_order_id', lsOrderId)
    .maybeSingle()
  if (existingOrder && Number(existingOrder.amount) > 0) {
    console.log(`[LS Webhook] 이미 처리된 주문(재전송): ${lsOrderId}`)
    return
  }

  const userId = await findUserId(payload.meta.custom_data?.user_id, attrs.user_email)
  if (!userId) {
    console.error(`[LS Webhook] 사용자 없음 — 주문 미생성 (order_id=${lsOrderId}, email=${attrs.user_email})`)
    reportLicenseIssue({
      kind: 'webhook', status: 'failure', event: 'license_issue_skipped', target: lsOrderId,
      error: '결제 완료 주문의 구매자를 회원에서 찾지 못해 주문·라이선스를 만들지 않았습니다(GenieWork 주문이면 키는 비활성 상태로 남음). 구매자 확인 후 수동 발급 필요.',
    })
    return
  }

  // variant_id로 옵션행 조회 — 같은 variant에 옵션행이 2개 이상이면(데이터 오류) .single()이
  // 에러를 내 productPrice=null로 떨어졌다(→ 옵션연결·라이선스 누락). 다중행에도 깨지지 않게
  // 활성·생성순 첫 행을 쓴다(옵션 라벨은 부정확할 수 있으나 결제/발급 흐름은 보존).
  const variantId = String(attrs.first_order_item?.variant_id)
  const { data: ppRows } = await admin
    .from('product_prices')
    .select('id, product_id, type, interval, price')
    .eq('lemon_squeezy_variant_id', variantId)
    .order('is_active', { ascending: false })
    .order('id', { ascending: true })
  if (ppRows && ppRows.length > 1) {
    console.warn(`[LS Webhook] variant_id ${variantId}에 옵션행 ${ppRows.length}개 매칭 — 첫 행 사용(옵션 라벨 부정확 가능·데이터 정정 필요) (order_id=${lsOrderId})`)
  }
  const productPrice = ppRows?.[0] ?? null

  let bundleId: string | null = null
  let productPriceId: string | null = productPrice?.id ?? null
  let productId: string | null = productPrice?.product_id ?? null

  if (!productPriceId) {
    const { data: bundleData } = await admin
      .from('bundles')
      .select('id')
      .or(`lemon_squeezy_monthly_variant_id.eq.${variantId},lemon_squeezy_annual_variant_id.eq.${variantId}`)
      .single()
    if (bundleData) bundleId = bundleData.id
  }

  if (!productPriceId && !bundleId) {
    console.error(`[LS Webhook] variant_id ${variantId}에 매칭되는 상품 없음 — 주문만 기록·라이선스 미생성 (order_id=${lsOrderId})`)
    reportLicenseIssue({
      kind: 'webhook', status: 'failure', event: 'license_issue_skipped', target: lsOrderId,
      error: `결제사 상품(variant ${variantId})이 등록된 옵션과 맞지 않아 라이선스를 만들지 않았습니다. 옵션 연결 확인 후 수동 발급 필요.`,
    })
  }

  const quantity = normalizeQuantity(attrs.first_order_item?.quantity)
  const providerDiscount = Number(attrs.discount_total ?? 0)

  // 결제사 값(항상 2자리 cents)을 우리 저장 규약(그 통화의 최소단위)으로 환산해 넣는다.
  // 원화는 결제사가 ×100으로 보내므로 여기서 100을 나눠야 화면 금액이 100배가 되지 않는다.
  // 원본값은 아래 provider_raw_*에 가공 없이 따로 남는다.
  // 금액(amount)은 결제의 본체다 — 숫자가 아니면 fromProviderAmount가 던지는 오류가 그대로
  // 위로 전파돼 이 주문은 기록되지 않고(0원 주문 둔갑 방지) 결제사가 재전송한다.
  const amountMinor = fromProviderAmount(attrs.total, attrs.currency)
  // 할인은 부수 값이다 — 숫자가 아니면 주문 자체를 막지 않도록 0으로 두고 서버 기록만 남긴다.
  let discountMinor = 0
  if (Number.isFinite(providerDiscount)) {
    discountMinor = fromProviderAmount(providerDiscount, attrs.currency)
  } else {
    console.error(
      `[LS Webhook] 할인 금액이 숫자가 아님(order_id=${lsOrderId}) — 할인 0으로 처리하고 주문은 계속 기록합니다.`,
    )
  }

  const orderInsert: Record<string, unknown> = {
    user_id: userId,
    lemon_squeezy_order_id: lsOrderId,
    status: 'paid',
    amount: amountMinor,
    currency: attrs.currency,
  }
  if (productPriceId) orderInsert.product_price_id = productPriceId
  if (bundleId) orderInsert.bundle_id = bundleId
  // 수량·할인 기록 — 038 마이그레이션 컬럼. 기본값(1·0)이면 생략해
  // 마이그레이션 미적용 상태에서도 일반 주문 INSERT는 깨지지 않게 한다.
  if (quantity > 1) orderInsert.quantity = quantity
  if (Number.isFinite(discountMinor) && discountMinor > 0) orderInsert.discount_amount = discountMinor
  // 결제사가 보낸 금액·통화 원본 보존(067) — 나중에 저장 규약을 바꾸더라도 "받은 값"은 남는다.
  // 컬럼이 아직 없으면 아예 넣지 않는다(마이그레이션 미적용 상태에서도 주문 생성은 깨지지 않게).
  if (await hasProviderRawColumns(admin)) {
    orderInsert.provider_raw_amount = attrs.total
    orderInsert.provider_raw_currency = attrs.currency
  }

  // 스텁 주문이 있으면 실금액·옵션연결로 보강(UPDATE), 없으면 신규 INSERT.
  // INSERT가 경쟁(subscription_created 선행)으로 중복키(23505)면 재조회 후 보강한다.
  // (기존엔 여기서 그대로 throw → "duplicate key" 실패로 주문이 스텁·라이선스 미발급 상태로 방치됐다.)
  let orderId: string
  if (existingOrder) {
    const { error: updErr } = await admin.from('orders').update(orderInsert).eq('id', existingOrder.id)
    if (updErr) throw new Error(`스텁 주문 보강 실패: ${updErr.message}`)
    orderId = existingOrder.id as string
    console.log(`[LS Webhook] 스텁 주문 보강 완료: ${orderId}`)
  } else {
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert(orderInsert)
      .select('id')
      .single()
    if (order) {
      orderId = order.id as string
      console.log(`[LS Webhook] 주문 생성 완료: ${orderId}`)
    } else if (orderErr?.code === '23505') {
      const { data: raced } = await admin
        .from('orders')
        .select('id')
        .eq('lemon_squeezy_order_id', lsOrderId)
        .single()
      if (!raced) throw new Error(`주문 생성 실패(경쟁 후 재조회 실패): ${orderErr.message}`)
      await admin.from('orders').update(orderInsert).eq('id', raced.id)
      orderId = raced.id as string
      console.log(`[LS Webhook] 경쟁 감지 — 기존 주문 보강: ${orderId}`)
    } else {
      throw new Error(`주문 생성 실패: ${orderErr?.message}`)
    }
  }

  // 금액 단위 점검 — after(): 발급 경로를 붙잡지 않는다. 저장은 이미 끝났고 값은 고치지 않는다.
  after(() =>
    warnIfAmountScaleLooksWrong({
      orderId,
      lsOrderId,
      currency: attrs.currency,
      receivedMinor: amountMinor,
      listPriceMajor: productPrice?.price != null ? Number(productPrice.price) : null,
      quantity,
      discountMinor: Number.isFinite(discountMinor) ? discountMinor : 0,
      productPriceId,
    }),
  )

  // 관리자 새 주문 알림 — after(): 응답이 나간 뒤 실행돼 결제·발급 경로를 붙잡지 않는다.
  // 이 지점(주문 확정~발급 사이)은 실패하면 재전송이 멱등 체크에 걸러져 복구되지 않는 구간이라,
  // 알림의 예외뿐 아니라 "SMTP 무응답으로 시간을 소모하는 것"조차 여기 있으면 안 된다(검증 지적).
  // 재전송은 위 멱등 체크에서 걸러져 이 지점에 다시 오지 않는다 — 주문당 한 통.
  after(async () => {
    try {
      let productName = '-'
      if (productId) {
        const { data: p } = await admin.from('products').select('name').eq('id', productId).maybeSingle()
        if (p?.name) productName = p.name
      } else if (bundleId) {
        productName = '번들 상품'
      }
      await notifyNewOrder({
        orderId,
        productName,
        quantity,
        // 주문 행에 저장한 값(환산 후 최소단위) 그대로 표시 — 재계산 없음, 관리자 화면과 같은 형식
        amountLabel: formatMoney(amountMinor, attrs.currency),
        buyerEmail: attrs.user_email,
        method: 'card',
        status: '결제 완료(paid)',
      })
    } catch (notifyErr) {
      console.error('[LS Webhook] 새 주문 알림 실패(무시):', notifyErr instanceof Error ? notifyErr.message : String(notifyErr))
    }
  })

  if (productPriceId && productId && productPrice?.type === 'one_time') {
    // 수량 N 주문 → 라이선스 N개 발급. tier는 옵션 행 license_tier 우선(best-effort)
    const licenseTier = await fetchLicenseTier(productPriceId)
    await createLicense(userId, orderId, productId, attrs.user_email, attrs.user_name, lsOrderId, quantity, licenseTier)
  }

  // 추천 커미션 적립 (일회성·구독 초기 공통의 "첫 결제"). 갱신은 subscription_payment_success.
  // 스키마-누락 관용 없음 — 실패 시 throw로 전파(웹훅 메인 catch가 로깅).
  await accrueCommission({
    sourceType: 'order',
    sourceId: lsOrderId,
    buyerUserId: userId,
    affiliateRefRaw: payload.meta.custom_data?.affiliate_ref ?? payload.meta.custom_data?.ref,
    // 커미션·크레딧도 주문과 같은 단위(통화 최소단위)로 적립한다 — 결제사 단위를 그대로 쓰면
    // 크레딧 잔액만 100배가 되어 주문 금액과 뜻이 달라진다.
    grossCents: amountMinor,
    currency: attrs.currency,
    orderId, // 첫 order 적립 시 attribution.converted_at·order_id 기록용(내부 uuid)
  })
}

// ─── subscription_payment_success 핸들러 (갱신 반복 적립) ────────────────────
// 초기 결제는 order_created가 이미 적립하므로 billing_reason='renewal'만 처리.
// data = subscription-invoice (data.id = 인보이스 단위 멱등 키). 금액은 정수 cents.

async function handleSubscriptionPaymentSuccess(payload: LSWebhookPayload) {
  const attrs = payload.data.attributes as LSSubscriptionInvoiceAttributes

  if (attrs.billing_reason !== 'renewal') {
    console.log(`[LS Webhook] subscription_payment_success(${attrs.billing_reason}) — 갱신 아님, 적립 skip`)
    return
  }

  const invoiceId = String(payload.data.id)
  const lsSubId = String(attrs.subscription_id)
  const admin = createAdminClient()

  // 구매자: 구독 행의 user_id 우선(신뢰), 폴백 custom_data.user_id
  const { data: sub } = await admin
    .from('subscriptions')
    .select('user_id, order_id')
    .eq('lemon_squeezy_subscription_id', lsSubId)
    .maybeSingle()

  let buyerUserId: string | null = (sub?.user_id as string) ?? null
  if (!buyerUserId && payload.meta.custom_data?.user_id) {
    buyerUserId = await findUserId(payload.meta.custom_data.user_id, attrs.user_email ?? '')
  }
  if (!buyerUserId) {
    console.error(`[LS Webhook] 갱신 적립: 구매자 미상 (sub=${lsSubId}, invoice=${invoiceId})`)
    return
  }

  // 통화를 한 번만 확정해 "환산"과 "적립 기록"에 같은 값을 쓴다.
  // 갱신 인보이스의 currency는 선택 필드라 비어 올 수 있는데, 비운 채로 환산하면
  // 환산이 통째로 생략되면서(자릿수 폴백 2 = 그대로) 값은 결제사 단위인데
  // 기록되는 통화는 설정값(예: KRW)이 되어 100배 어긋난 적립 행이 남는다.
  let renewalCurrency = (attrs.currency ?? '').trim()
  if (!renewalCurrency && sub?.order_id) {
    // 구독에 연결된 주문의 통화를 쓴다(orders.currency는 NOT NULL).
    // ★ 단, subscription_created가 만든 스텁 주문은 통화가 'KRW'로 박혀 있으므로(아래 스텁 생성부)
    //   그 값을 확정으로 받으면 안 된다. 이 파일이 이미 쓰는 판별 기준과 같게
    //   "실금액이 채워진 주문(amount > 0)"의 통화만 인정한다.
    const { data: ord } = await admin
      .from('orders')
      .select('currency, amount')
      .eq('id', sub.order_id)
      .maybeSingle()
    if (ord && Number(ord.amount) > 0) {
      renewalCurrency = ((ord.currency as string | undefined) ?? '').trim()
    }
  }
  if (!renewalCurrency) {
    // 돈 값을 추측한 단위로 적립하지 않는다 — 건너뛰되 조용히 넘어가지는 않는다.
    console.error(`[LS Webhook] 갱신 적립 건너뜀: 통화 미상 (sub=${lsSubId}, invoice=${invoiceId})`)
    await logNotification({
      kind: 'webhook',
      status: 'failure',
      event: 'subscription_payment_success',
      target: invoiceId,
      error: '통화를 확정하지 못해 커미션 적립을 건너뛰었습니다(수동 확인 필요).',
    })
    return
  }

  // 갱신 금액이 숫자가 아니면 커미션 적립만 건너뛴다 — 오류를 던져 성공 이벤트 전체를
  // 되돌리지 않도록(위 '통화 미상' 처리와 같은 방식) 큰 소리로 기록만 남기고 멈춘다.
  if (!Number.isFinite(Number(attrs.total))) {
    console.error(
      `[LS Webhook] 갱신 금액이 숫자가 아님(sub=${lsSubId}, invoice=${invoiceId}) — 커미션 적립 건너뜀`,
    )
    await logNotification({
      kind: 'webhook',
      status: 'failure',
      event: 'subscription_payment_success',
      target: invoiceId,
      error: '갱신 금액이 숫자가 아니어서 커미션 적립을 건너뛰었습니다(수동 확인 필요).',
    })
    return
  }

  await accrueCommission({
    sourceType: 'subscription_renewal',
    sourceId: invoiceId,
    buyerUserId,
    affiliateRefRaw: payload.meta.custom_data?.affiliate_ref ?? payload.meta.custom_data?.ref,
    // 갱신 적립도 첫 결제와 같은 단위(통화 최소단위)로 맞춘다
    grossCents: fromProviderAmount(attrs.total, renewalCurrency),
    currency: renewalCurrency,
    subscriptionId: lsSubId,
  })
}

// ─── subscription_payment_refunded 핸들러 (갱신 결제 환불 → 커미션 반전) ──────
// 갱신 환불은 order_refunded가 아니라 이 이벤트로 도착(data = subscription-invoice).
// data.id = 갱신 인보이스 id = 갱신 커미션의 source_id 와 일치하므로 그대로 반전한다.
// (라이선스는 건드리지 않는다 — 취소돼도 기간 끝 expired 때 꺼진다. 즉시 끊으려면 관리자 회수.
//  2026-10-08 운영자 결정)

async function handleSubscriptionPaymentRefunded(payload: LSWebhookPayload) {
  const invoiceId = String(payload.data.id)
  console.log(`[LS Webhook] 구독 갱신 환불 수신: invoice ${invoiceId}`)
  await reverseCommissionsBySource('subscription_renewal', invoiceId)
}

// ─── subscription_created 핸들러 ─────────────────────────────────────────────

async function handleSubscriptionCreated(payload: LSWebhookPayload) {
  const attrs = payload.data.attributes as LSSubscriptionAttributes
  const lsSubId = String(payload.data.id)

  const admin = createAdminClient()

  // 이미 저장된 구독인지 확인한다. ★ 여기서 return하지 않는다 —
  // 예전에는 곧바로 return해서, 구독 행은 저장됐는데 그 뒤 createLicense가 실패한 경우
  // (등급 미결정 → throw → 500 → LS 재전송) 재전송이 이 줄에 걸려 라이선스가 영원히
  // 발급되지 않았다. createLicense 안 주석이 약속하는 "재전송으로 자가 치유"는
  // 주문(order_created) 경로에서만 참이었고 구독 경로에서는 거짓이었다.
  // 건너뛸 것은 "구독 행 INSERT" 하나뿐이고, 라이선스 발급은 항상 지나가게 둔다.
  // 중복 발급은 createLicense가 자기 멱등 가드로 막는다(같은 order_id의 licenses 행 존재 시 skip).
  const { data: existingSub } = await admin
    .from('subscriptions')
    .select('id')
    .eq('lemon_squeezy_subscription_id', lsSubId)
    .single()
  if (existingSub) {
    console.log(`[LS Webhook] 이미 저장된 구독 — 구독 INSERT만 건너뛰고 라이선스 발급은 확인한다: ${lsSubId}`)
  }

  const userId = await findUserId(payload.meta.custom_data?.user_id, attrs.user_email)
  if (!userId) {
    console.error(`[LS Webhook] 구독 사용자 없음 — 구독/라이선스 미생성 (order_id=${attrs.order_id}, sub=${lsSubId}, email=${attrs.user_email})`)
    reportLicenseIssue({
      kind: 'webhook', status: 'failure', event: 'license_issue_skipped', target: String(attrs.order_id),
      error: `구독(${lsSubId}) 구매자를 회원에서 찾지 못해 구독·라이선스를 만들지 않았습니다(GenieWork 주문이면 키는 비활성 상태로 남음). 구매자 확인 후 수동 발급 필요.`,
    })
    return
  }

  // variant_id로 옵션행 조회 — 다중행(데이터 오류)에도 깨지지 않게 활성·생성순 첫 행 사용.
  // (여기서 null이면 sub·주문에 product_price_id가 안 붙어 결제화면이 "알 수 없음"으로 나온다.)
  const variantId = String(attrs.variant_id)
  const { data: ppRows } = await admin
    .from('product_prices')
    .select('id, product_id, interval')
    .eq('lemon_squeezy_variant_id', variantId)
    .order('is_active', { ascending: false })
    .order('id', { ascending: true })
  if (ppRows && ppRows.length > 1) {
    console.warn(`[LS Webhook] (sub) variant_id ${variantId}에 옵션행 ${ppRows.length}개 매칭 — 첫 행 사용 (sub=${lsSubId})`)
  }
  const productPrice = ppRows?.[0] ?? null

  let bundleId: string | null = null
  if (!productPrice) {
    const { data: bundleData } = await admin
      .from('bundles')
      .select('id')
      .or(`lemon_squeezy_monthly_variant_id.eq.${variantId},lemon_squeezy_annual_variant_id.eq.${variantId}`)
      .single()
    if (bundleData) bundleId = bundleData.id
  }
  if (!productPrice && !bundleId) {
    console.error(`[LS Webhook] (sub) variant_id ${variantId}에 매칭되는 상품 없음 — 라이선스 미생성 (sub=${lsSubId})`)
    reportLicenseIssue({
      kind: 'webhook', status: 'failure', event: 'license_issue_skipped', target: String(attrs.order_id),
      error: `구독(${lsSubId})의 결제사 상품(variant ${variantId})이 등록된 옵션과 맞지 않아 라이선스를 만들지 않았습니다. 옵션 연결 확인 후 수동 발급 필요.`,
    })
  }

  // 구독 수량(좌석) — 스텁 주문 기록·라이선스 N개 발급에 공용
  const quantity = normalizeQuantity(attrs.first_subscription_item?.quantity)

  const lsOrderId = String(attrs.order_id)
  let orderId: string | null = null
  const { data: existingOrder } = await admin
    .from('orders')
    .select('id')
    .eq('lemon_squeezy_order_id', lsOrderId)
    .single()

  if (existingOrder) {
    orderId = existingOrder.id
  } else {
    console.log(`[LS Webhook] 주문 미존재, subscription_created에서 스텁 생성: ${lsOrderId}`)
    const orderInsert: Record<string, unknown> = {
      user_id: userId,
      lemon_squeezy_order_id: lsOrderId,
      status: 'paid',
      amount: 0,
      currency: 'KRW', // 스토어 통화(KRW)로 통일 — 실제 금액·통화는 order_created가 채움(여기선 스텁)
    }
    if (productPrice) orderInsert.product_price_id = productPrice.id
    if (bundleId) orderInsert.bundle_id = bundleId
    if (quantity > 1) orderInsert.quantity = quantity  // 038 마이그레이션 컬럼 — 기본값(1)이면 생략
    const { data: newOrder, error: insErr } = await admin
      .from('orders')
      .insert(orderInsert)
      .select('id')
      .single()
    if (insErr?.code === '23505') {
      // 경쟁: order_created가 먼저 INSERT함 → 기존 주문 사용(실금액 보존, 스텁 재생성 안 함)
      const { data: raced } = await admin
        .from('orders').select('id').eq('lemon_squeezy_order_id', lsOrderId).single()
      // 재조회까지 실패하면 orderId가 null이 돼 발급이 조용히 건너뛰어진다 → 재전송으로 치유
      if (!raced?.id) throw new Error(`(sub) 경쟁 감지 후 기존 주문 재조회 실패: ${lsOrderId}`)
      orderId = raced.id
      console.log(`[LS Webhook] (sub) 경쟁 감지 — 기존 주문 사용: ${orderId}`)
    } else {
      // 그 밖의 실패를 삼키면 orderId가 null이 돼 아래 발급이 조용히 건너뛰어진다 → 재전송으로 치유
      if (insErr || !newOrder) throw new Error(`(sub) 스텁 주문 생성 실패: ${insErr?.message ?? '응답 없음'}`)
      orderId = newOrder.id
    }
  }

  const billingInterval = productPrice?.interval === 'annual' ? 'annual' : 'monthly'

  const subInsert: Record<string, unknown> = {
    user_id: userId,
    order_id: orderId,
    lemon_squeezy_subscription_id: lsSubId,
    status: mapLSSubStatus(attrs.status),
    current_period_start: new Date().toISOString(),
    current_period_end: attrs.renews_at ?? null,
    cancel_at_period_end: attrs.cancelled,
    billing_interval: billingInterval,
    customer_portal_url: attrs.urls?.customer_portal ?? null,
  }
  if (productPrice) subInsert.product_price_id = productPrice.id
  if (bundleId) subInsert.bundle_id = bundleId

  // 구독 행은 없을 때만 만든다(재전송이면 위에서 이미 찾았다). 라이선스 발급은 아래에서 항상 확인한다.
  if (!existingSub) {
    const { data: sub, error: subErr } = await admin
      .from('subscriptions')
      .insert(subInsert)
      .select('id')
      .single()

    if (subErr || !sub) {
      throw new Error(`구독 생성 실패: ${subErr?.message}`)
    }

    console.log(`[LS Webhook] 구독 생성 완료: ${sub.id}`)
  }

  if (productPrice?.product_id && orderId) {
    // 구독 수량(좌석) N → 라이선스 N개 발급. tier는 옵션 행 license_tier 우선(best-effort)
    const licenseTier = await fetchLicenseTier(productPrice.id)
    await createLicense(userId, orderId, productPrice.product_id, attrs.user_email, attrs.user_name, lsOrderId, quantity, licenseTier)
  }
}

// ─── license_key_created 핸들러 (LS 자동 발급 키를 정식 키로 반영) ───────────────
// LS "License keys" ON 제품은 구매 시 license_key_created가 별도로 도착한다(타이밍상
// subscription_created보다 먼저 올 수 있음). 이 키를 order_id로 license_keys에 반영해
// DB 키 = 이메일 키가 되게 한다. ★GenieWork 전용 — geniestock 오라우팅 금지.

async function handleLicenseKeyCreated(payload: LSWebhookPayload) {
  const attrs = payload.data.attributes as LSLicenseKeyAttributes
  const lsKey       = attrs.key
  const lsOrderId   = attrs.order_id != null ? String(attrs.order_id) : ''
  const lsProductId = attrs.product_id != null ? String(attrs.product_id) : ''
  const userEmail   = attrs.user_email ?? null

  if (!lsKey || !lsOrderId) {
    console.warn('[LS Webhook] license_key_created: key/order_id 누락 — skip')
    return
  }

  // product 판별: LS product_id → product_prices.lemon_squeezy_product_id → products.slug → isSupabaseProduct
  const supaSlug = await resolveSupabaseProductByLsProductId(lsProductId)
  if (supaSlug !== 'geniework') {
    // geniework가 아니면 아무것도 안 함 (geniestock 오라우팅 절대 금지 · geniepost 무관)
    console.log(`[LS Webhook] license_key_created: geniework 아님(${supaSlug ?? 'unknown'}) — skip (order_id=${lsOrderId})`)
    return
  }

  // GW DB에 LS 키 반영 (행 있으면 UPDATE, 없으면 stub INSERT)
  const { action, replacedKey } = await supaApplyLsKeyForOrder({
    lsOrderId,
    lsKey,
    product: 'geniework',
    buyerEmail: userEmail,
  })
  console.log(`[LS Webhook] license_key_created: geniework GW DB ${action} (order_id=${lsOrderId})`)

  // 본체 licenses 행이 이미 있으면 serial_key·LS키 컬럼 동기화 (없으면 subscription_created가 finalKey로 생성)
  // replacedKey가 있으면 GW DB에서 교체된 "그 행"과 같은 키의 본체 행만 동기화 (수량 N 정합)
  await syncCoreLicenseKey(lsOrderId, lsKey, replacedKey ?? null)
}

// LS product_id(숫자 문자열)로 CoreZent 본체에서 제품 판별.
// product_prices.lemon_squeezy_product_id 시드 기준 → products.slug → isSupabaseProduct.
// (license_key_created 선도착 시 orders가 아직 없을 수 있어 product_id→slug 경로 사용 — orders 비의존.)
async function resolveSupabaseProductByLsProductId(
  lsProductId: string,
): Promise<'geniestock' | 'geniework' | null> {
  if (!lsProductId) return null
  const admin = createAdminClient()
  const { data: ppRows } = await admin
    .from('product_prices')
    .select('product_id')
    .eq('lemon_squeezy_product_id', lsProductId)
    .limit(1)
  const corePid = ppRows?.[0]?.product_id as string | undefined
  if (!corePid) return null
  const { data: product } = await admin
    .from('products')
    .select('slug')
    .eq('id', corePid)
    .single()
  return isSupabaseProduct(product?.slug)
}

// 본체 licenses 행이 있으면 serial_key·lemon_squeezy_license_key를 LS 키로 동기화(대시보드 일관).
// 수량 N 주문은 행이 N개일 수 있음 — LS 키(주문당 1개)는 "GW DB에서 교체된 옛 키(replacedKey)와
// 같은 키의 행"에 반영해 두 DB의 키 집합을 일치시킨다. replacedKey가 없으면 첫 행에 반영.
// 어느 행이든 이미 LS 키를 가지고 있으면 noop (멱등).
async function syncCoreLicenseKey(lsOrderId: string, lsKey: string, replacedKey?: string | null) {
  const admin = createAdminClient()
  const { data: order } = await admin
    .from('orders')
    .select('id')
    .eq('lemon_squeezy_order_id', lsOrderId)
    .maybeSingle()
  if (!order?.id) return
  const { data: lics } = await admin
    .from('licenses')
    .select('id, serial_key')
    .eq('order_id', order.id)
    .order('created_at', { ascending: true })
  if (!lics || lics.length === 0) return
  if (lics.some((l) => l.serial_key === lsKey)) return
  const target = (replacedKey ? lics.find((l) => l.serial_key === replacedKey) : null) ?? lics[0]
  const { error } = await admin
    .from('licenses')
    .update({ serial_key: lsKey, lemon_squeezy_license_key: lsKey })
    .eq('id', target.id)
  if (error) console.error('[LS Webhook] 본체 licenses 키 동기화 실패:', error.message)
}

// ─── subscription_updated 핸들러 ─────────────────────────────────────────────

async function handleSubscriptionUpdated(payload: LSWebhookPayload) {
  const attrs = payload.data.attributes as LSSubscriptionAttributes
  const lsSubId = String(payload.data.id)
  const newStatus = mapLSSubStatus(attrs.status)

  const admin = createAdminClient()
  const { error } = await admin
    .from('subscriptions')
    .update({
      status: newStatus,
      current_period_end: attrs.renews_at ?? null,
      cancel_at_period_end: attrs.cancelled,
      customer_portal_url: attrs.urls?.customer_portal ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('lemon_squeezy_subscription_id', lsSubId)

  if (error) throw new Error(`구독 업데이트 실패: ${error.message}`)
  console.log(`[LS Webhook] 구독 업데이트 완료: ${lsSubId} → ${newStatus}`)

  // 라이선스 조회 (Sheets 업데이트 + DB 동기화) — 수량 N 주문이면 N개 전부
  const licInfo = await findLicensesByLsSubId(lsSubId)

  // 본체 licenses 갱신이 실패했는지 — 실패를 삼키면 고객 화면 만료일만 옛값으로 남는다
  let siteLicenseError: string | null = null

  // 구독 갱신 시 → license.expires_at 동기화 + (GenieStock: Supabase / GeniePost: Sheets) 갱신
  // 동기화 실패는 삼키지 않고 상위로 전파 → 웹훅 500 → LS 재전송(멱등 UPDATE라 재전송 안전).
  if (attrs.renews_at && licInfo) {
    // DB license.expires_at를 구독 갱신일과 동기화 (주문의 모든 라이선스 공통)
    const { error: licSyncErr } = await admin
      .from('licenses')
      // 상태는 활성일 때만 되살린다 — expired 통지가 뒤늦게 와도 대시보드가 '활성'으로 돌아가지 않게
      .update({ expires_at: attrs.renews_at, ...(newStatus === 'active' ? { status: 'active' } : {}) })
      .eq('order_id', licInfo.orderId)
      // 관리자가 회수·중지한 키는 건드리지 않는다 — 조건이 없으면 다음 갱신 통지가 회수를 되살린다
      .neq('status', 'revoked')
    // 여기서 바로 멈추지 않는다 — 앱 DB·시트 동기화와 플랜 변경은 예전처럼 끝까지 하고, 맨 끝에서 알린다
    if (licSyncErr) siteLicenseError = licSyncErr.message

    // 키별 라우팅: 어느 라이선스 DB(공유+GW)에 있는지 찾아 그 DB로 동기화, 없으면 GeniePost(Sheets)
    for (const lic of licInfo.licenses) {
      // 회수·중지된 키는 앱 DB·시트도 그대로 둔다(만료일 갱신·다시 켜기 모두 건너뜀).
      // 다시 쓰게 하려면 관리자가 직접 「다시 사용」으로 풀어야 한다.
      if (lic.status === 'revoked') {
        console.log(`[LS Webhook] 회수·중지된 키라 갱신 동기화 건너뜀: ${maskSecret(lic.serialKey, 8)}`)
        continue
      }
      const found = await supaFindLicenseInAnyDb(lic.serialKey)
      if (found) {
        // GenieStock/GenieWork 경로 — 찾은 DB(found.db)에 만료일/활성 동기화
        const p = found.db === 'geniework' ? 'geniework' : 'geniestock'
        await supaUpdateLicenseExpiry(lic.serialKey, attrs.renews_at, p)
        if (newStatus === 'active') {
          await supaSetLicenseActive(lic.serialKey, true, p)
        }
        console.log(`[LS Webhook] Supabase(${found.db}) 만료일 동기화 완료: ${maskSecret(lic.serialKey, 8)}`)
      } else {
        // GeniePost 경로 — Sheets 동기화 (기존 로직 그대로)
        await updateLicenseExpiry({ serialKey: lic.serialKey, expiresAt: attrs.renews_at })
        if (newStatus === 'active') {
          await updateLicenseStatus({ serialKey: lic.serialKey, status: '활성' })
        }
        console.log(`[LS Webhook] 라이선스 만료일 동기화 완료: ${maskSecret(lic.serialKey, 8)}`)
      }
    }
  }

  // ── 플랜 변경 갈래(추가) — 위 기존 갱신·동기화 흐름은 그대로 두고, 통지에 실린
  //    variant가 우리 기록과 다를 때만 옵션행·라이선스 대수를 따라 바꾼다.
  await syncPlanChangeIfNeeded(payload)

  // 본체 만료일 맞추기가 실패했으면 500으로 알린다 → 결제사 재전송(같은 값 UPDATE라 다시 받아도 안전)
  if (siteLicenseError) throw new Error(`라이선스 만료일 동기화 실패(본체): ${siteLicenseError}`)
}

/**
 * @함수명: syncPlanChangeIfNeeded
 * @설명: subscription_updated에 실려 온 새 플랜(variant)을 우리 기록과 대조해,
 *        다르면 ① 전용 라이선스 DB의 tier(PC 한도) → ② 본체 subscriptions.product_price_id
 *        순서로 함께 갱신한다. 결제사가 알려준 값을 그대로 따라갈 뿐 금액 계산은 없다.
 *
 *        ★ 두 DB 일관성 보장: 멱등 판정 키를 "나중에 갱신하는 본체"에 둔다 —
 *        본체가 새 variant를 가리키면 전용 DB는 이미 갱신된 뒤라는 뜻이다.
 *        전용 DB만 성공하고 본체가 실패하면 throw → 웹훅 500 → LS 재전송 →
 *        같은 값 재UPDATE(무해) 후 본체 재시도로 수렴한다. 재전송이 소진되면
 *        실패 알림(notification_logs)이 남아 관리자가 수동 복구할 수 있다.
 *
 *        ★ 등록된 PC는 건드리지 않는다 — 내림(다운그레이드) 통지도 tier만 따라
 *        바꾼다. 기존 PC 인증은 유지되고 신규 등록만 새 한도로 막히는 것이
 *        인증 코드의 기존 검사 순서다(등록된 HWID 통과가 한도 검사보다 먼저).
 * @매개변수: payload - subscription_updated 웹훅 페이로드
 * @반환값: 없음(반영 불가 사유는 알림으로 남기고, 재전송으로 치유 가능한 실패만 throw)
 */
async function syncPlanChangeIfNeeded(payload: LSWebhookPayload): Promise<void> {
  const attrs = payload.data.attributes as LSSubscriptionAttributes
  const lsSubId = String(payload.data.id)
  const newVariantId = String(attrs.variant_id ?? '')
  if (!newVariantId || newVariantId === 'undefined' || newVariantId === '0') return

  const admin = createAdminClient()

  // 1) 우리 구독 행과 현재 옵션행 — 구독 미기록(수동 데이터 등)이면 판단 대상 아님
  const { data: sub } = await admin
    .from('subscriptions')
    .select('id, order_id, product_price_id, bundle_id')
    .eq('lemon_squeezy_subscription_id', lsSubId)
    .maybeSingle()
  if (!sub) return

  // 옵션행이 연결되지 않은 구독(번들·레거시)은 현재 variant를 알 수 없어 대조가 불가능하다.
  // 이 상태는 재전송으로 치유되지 않으므로 throw하면 안 된다(기존에 정상 처리되던
  // subscription_updated가 전부 500이 되는 회귀 — 검증 지적). 번들은 정상 상태라 조용히,
  // 그 밖의 미연결만 관리자에게 표면화하고 넘어간다.
  if (!sub.product_price_id) {
    if (!sub.bundle_id) {
      await logNotification({
        kind: 'webhook', status: 'failure', event: '플랜 변경 대조 불가 — 옵션행 미연결',
        target: `sub:${lsSubId}`,
        error: `구독에 옵션행(product_price_id)이 연결돼 있지 않아 플랜 변경 여부를 대조하지 못했습니다(통지 variant ${newVariantId}). 필요 시 관리자에서 확인하세요.`,
      })
    }
    return
  }

  let currentVariantId: string | null = null
  let currentProductId: string | null = null
  let currentLabel = ''
  {
    const { data: cur } = await admin
      .from('product_prices')
      .select('lemon_squeezy_variant_id, product_id, option_axis1_label, option_axis2_label')
      .eq('id', sub.product_price_id)
      .maybeSingle()
    currentVariantId = cur?.lemon_squeezy_variant_id ?? null
    currentProductId = cur?.product_id ?? null
    currentLabel = [cur?.option_axis1_label, cur?.option_axis2_label].filter(Boolean).join(' · ')
  }

  // 2) 멱등 판정 — 본체가 이미 새 variant를 가리키면 처리 완료 상태(재전송이어도 안전)
  if (currentVariantId === newVariantId) return

  // 3) 새 variant의 옵션행 — 조회 자체의 실패와 "행 없음"을 구분한다(검증 지적: 오류를
  //    버리면 쿼리 실패가 '옵션 행 없음'으로 위장돼 원인을 오도한다). 정렬은 기존 조회
  //    관례와 동일하게 활성 행 우선(비활성 중복 행이 허용되는 구조 — 042 부분 유니크).
  //    행이 없으면 옵션행을 등록해야 반영되므로 발급의 license_tier_missing 전례처럼
  //    알림 후 throw(웹훅 500 → LS 재전송 → 등록 후 자가 치유).
  const { data: ppRows, error: ppErr } = await admin
    .from('product_prices')
    .select('id, product_id, license_tier, interval, option_axis1_label, option_axis2_label')
    .eq('lemon_squeezy_variant_id', newVariantId)
    .order('is_active', { ascending: false })
    .order('id', { ascending: true })
  if (ppErr) {
    throw new Error(`플랜 변경 — 옵션 행 조회 실패: ${ppErr.message} (sub=${lsSubId}, variant=${newVariantId})`)
  }
  const newPP = ppRows?.[0]
  if (!newPP) {
    await logNotification({
      kind: 'webhook', status: 'failure', event: '플랜 변경 미반영 — 옵션 행 없음',
      target: `sub:${lsSubId}`,
      error: `variant ${newVariantId}에 매칭되는 옵션 행(product_prices)이 없어 라이선스 대수를 못 바꿨습니다. 옵션 행 등록 후 웹훅 재전송이 오면 자동 반영됩니다.`,
    })
    throw new Error(`플랜 변경 미반영 — variant ${newVariantId} 옵션 행 없음 (sub=${lsSubId})`)
  }
  if (ppRows.length > 1) {
    console.warn(`[LS Webhook] (plan) variant ${newVariantId}에 옵션 행 ${ppRows.length}개 — 활성 우선 첫 행 사용 (sub=${lsSubId})`)
  }
  const newLabel = [newPP.option_axis1_label, newPP.option_axis2_label].filter(Boolean).join(' · ')

  // 다른 상품으로 바뀐 통지 — 라이선스 구조가 달라 자동 반영하지 않는다(재전송으로도
  // 해결되지 않는 구조적 상황이라 throw 없이 알림만 — 관리자 수동 처리 대상).
  if (currentProductId && newPP.product_id !== currentProductId) {
    await logNotification({
      kind: 'webhook', status: 'failure', event: '플랜 변경 미반영 — 다른 상품',
      target: `sub:${lsSubId}`,
      error: `구독이 다른 상품의 variant(${newVariantId})로 바뀌었습니다. 자동 반영 대상이 아니라 관리자 확인이 필요합니다(현재 옵션: ${currentLabel || '?'} → 통지 옵션: ${newLabel || '?'}).`,
    })
    return
  }

  // 4) 전용 라이선스 DB의 tier 갱신 — GenieStock·GenieWork 상품만(시트 상품은 tier 없음)
  const { data: prod } = await admin
    .from('products')
    .select('slug')
    .eq('id', newPP.product_id)
    .maybeSingle()
  const supaSlug = isSupabaseProduct((prod?.slug ?? '').toLowerCase())

  if (supaSlug) {
    const newTier = normalizeTier(newPP.license_tier)
    if (!newTier) {
      // 발급의 license_tier_missing과 같은 전례 — 옵션 행에 유효 tier를 넣으면 재전송 때 치유
      await logNotification({
        kind: 'webhook', status: 'failure', event: '플랜 변경 미반영 — tier 미결정',
        target: `sub:${lsSubId}`,
        error: `새 옵션 행(variant ${newVariantId})의 license_tier가 비었거나 유효하지 않아 PC 한도를 못 바꿨습니다. 옵션 행에 유효 tier(1pc/3pc/5pc/10pc/lite/pro/max)를 입력하세요.`,
      })
      throw new Error(`플랜 변경 미반영 — tier 미결정 (sub=${lsSubId}, variant=${newVariantId})`)
    }

    const licInfo = await findLicensesByLsSubId(lsSubId)
    if (!licInfo) {
      // 발급된 라이선스가 없는 구독 — 대수를 바꿀 대상이 없다. 옵션행만 따라가고 사실을 남긴다.
      await logNotification({
        kind: 'webhook', status: 'failure', event: '플랜 변경 — 라이선스 없음',
        target: `sub:${lsSubId}`,
        error: `플랜 변경 통지를 받았지만 이 구독에 연결된 라이선스가 없어 대수 변경 없이 옵션만 갱신했습니다.`,
      })
    } else {
      // "어느 DB에 있는지 조회 후 선택" 방식은 조회가 조용히 실패하면(findLicenseInAnyDb가
      // 오류를 삼키고 null) 시트 키로 오인해 tier를 영영 안 바꾸는 구멍이 있다(검증 지적).
      // 대신 양쪽 DB에 UPDATE를 직접 보낸다 — 키가 없는 DB에서는 0행 갱신(무해)이고,
      // DB 장애·실패는 throw로 그대로 전파돼 웹훅 500 → LS 재전송으로 수렴한다.
      // 시트(GeniePost) 키는 양쪽 모두 0행이라 자연히 대상에서 빠진다.
      for (const lic of licInfo.licenses) {
        await supaUpdateLicenseTier(lic.serialKey, newTier, 'geniework')
        await supaUpdateLicenseTier(lic.serialKey, newTier, 'geniestock')
        console.log(`[LS Webhook] (plan) tier 변경 반영: ${maskSecret(lic.serialKey, 8)} → ${newTier}`)
      }
    }
  }

  // 5) 본체 갱신(멱등 판정 키) — 여기가 성공해야 "처리 완료"로 기록된다.
  //    결제 주기 표시(billing_interval)도 새 옵션행 기준으로 맞춘다(월↔연 통지 대비).
  const subUpdate: Record<string, unknown> = {
    product_price_id: newPP.id,
    updated_at: new Date().toISOString(),
  }
  if (newPP.interval) subUpdate.billing_interval = newPP.interval
  const { error: subErr } = await admin
    .from('subscriptions')
    .update(subUpdate)
    .eq('id', sub.id)
  if (subErr) {
    throw new Error(`플랜 변경 — 구독 옵션행 갱신 실패: ${subErr.message}`)
  }

  // 6) 무엇이 바뀌었는지 기록 — 관리자 → 모니터링 로그에서 조회된다
  await logNotification({
    kind: 'webhook', status: 'success',
    event: `플랜 변경 반영 — ${currentLabel || '(옵션 미상)'} → ${newLabel || `variant ${newVariantId}`}`,
    target: `sub:${lsSubId}`,
  })
  console.log(`[LS Webhook] 플랜 변경 반영 완료: ${lsSubId} (${currentLabel || '?'} → ${newLabel || newVariantId})`)
}

// ─── subscription_cancelled / expired 핸들러 ─────────────────────────────────

async function handleSubscriptionCancelled(payload: LSWebhookPayload) {
  const attrs = payload.data.attributes as LSSubscriptionAttributes
  const lsSubId = String(payload.data.id)
  const isCancelled = payload.meta.event_name === 'subscription_cancelled'

  const admin = createAdminClient()

  const { error } = await admin
    .from('subscriptions')
    .update({
      status: isCancelled ? 'cancelled' : 'expired',
      cancel_at_period_end: isCancelled ? true : false,
      current_period_end: attrs.ends_at ?? attrs.renews_at ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('lemon_squeezy_subscription_id', lsSubId)

  if (error) throw new Error(`구독 취소 처리 실패: ${error.message}`)
  console.log(`[LS Webhook] 구독 취소/만료 처리 완료: ${lsSubId}`)

  // 취소 = 자동 갱신 중단일 뿐, 이미 결제한 기간(ends_at)까지는 계속 사용 가능.
  // 라이선스는 그 기간이 끝나 subscription_expired가 올 때만 끈다.
  if (isCancelled) return

  // 연결된 라이선스 상태도 expired로 변경 (수량 N 주문이면 N개 전부)
  const licInfo = await findLicensesByLsSubId(lsSubId)
  // 본체 licenses 상태 변경이 실패했는지 — 앱 DB·시트 비활성화는 예전처럼 끝까지 하고, 맨 끝에서 알린다
  let siteLicenseError: string | null = null
  if (licInfo) {
    const { error: licErr } = await admin
      .from('licenses')
      .update({ status: 'expired' })
      .eq('order_id', licInfo.orderId)
      // 회수 표시는 덮지 않는다 — expired로 바뀌면 다음 결제 성공 통지가 회수한 키를 되살린다
      .neq('status', 'revoked')
    if (licErr) siteLicenseError = licErr.message

    // 동기화 실패는 삼키지 않고 전파 → 500 → LS 재전송(멱등 비활성화라 재전송 안전)
    // 키별 라우팅: 양쪽 DB(공유+GW)에서 키를 찾아 그 DB로 비활성화, 없으면 GeniePost(Sheets)
    for (const lic of licInfo.licenses) {
      const found = await supaFindLicenseInAnyDb(lic.serialKey)
      if (found) {
        const p = found.db === 'geniework' ? 'geniework' : 'geniestock'
        await supaSetLicenseActive(lic.serialKey, false, p)
        console.log(`[LS Webhook] Supabase(${found.db}) 비활성화 완료: ${maskSecret(lic.serialKey, 8)}`)
      } else {
        await updateLicenseStatus({ serialKey: lic.serialKey, status: '중지' })
        console.log(`[LS Webhook] Sheets 상태 중지 처리 완료: ${maskSecret(lic.serialKey, 8)}`)
      }
    }
  }

  // 본체 상태를 못 바꿨으면 500으로 알린다 → 결제사 재전송(같은 값 UPDATE라 다시 받아도 안전)
  if (siteLicenseError) throw new Error(`라이선스 만료 처리 실패(본체): ${siteLicenseError}`)
}

// ─── subscription_payment_failed 핸들러 ──────────────────────────────────────

async function handlePaymentFailed(payload: LSWebhookPayload) {
  // 이 이벤트의 data는 subscription-invoice다 — data.id는 인보이스 번호이고,
  // 실제 구독 번호는 attributes.subscription_id에 있다(결제 성공 핸들러와 같은 출처).
  // 예전에는 인보이스 번호를 구독 번호로 잘못 써서 늘 0건 갱신 → 라이선스 정지가 조용히 안 됐다.
  const attrs = payload.data.attributes as LSSubscriptionInvoiceAttributes
  const lsSubId = String(attrs.subscription_id)
  const invoiceId = String(payload.data.id)

  const admin = createAdminClient()

  // 구독 상태를 expired로 업데이트
  const { data: updatedSubs, error } = await admin
    .from('subscriptions')
    .update({
      status: 'expired',
      updated_at: new Date().toISOString(),
    })
    .eq('lemon_squeezy_subscription_id', lsSubId)
    .select('id')

  if (error) throw new Error(`결제 실패 처리 실패: ${error.message}`)

  // 0건 갱신은 조용히 넘기지 않는다 — 구독을 못 찾으면 라이선스 정지가 적용되지 않은 것이므로
  // 오류로 남겨 수동 확인을 유도한다.
  if (!updatedSubs || updatedSubs.length === 0) {
    console.error(
      `[LS Webhook] 결제 실패 처리: 구독 ${lsSubId}(invoice ${invoiceId})에 해당하는 행이 없어 0건 갱신 — 라이선스 정지가 적용되지 않았습니다.`,
    )
    await logNotification({
      kind: 'webhook',
      status: 'failure',
      event: 'subscription_payment_failed',
      target: lsSubId,
      error: '결제 실패 처리: 해당 구독을 찾지 못해 0건 갱신(라이선스 정지 미적용, 수동 확인 필요).',
    })
  } else {
    console.log(`[LS Webhook] 결제 실패 처리 완료: ${lsSubId}`)
  }

  // 연결된 라이선스 상태도 expired로 변경 + (GenieStock: Supabase / GeniePost: Sheets) 중지
  // (수량 N 주문이면 N개 전부)
  const licInfo = await findLicensesByLsSubId(lsSubId)
  // 본체 licenses 상태 변경이 실패했는지 — 앱 DB·시트 비활성화는 예전처럼 끝까지 하고, 맨 끝에서 알린다
  let siteLicenseError: string | null = null
  if (licInfo) {
    const { error: licErr } = await admin
      .from('licenses')
      .update({ status: 'expired' })
      .eq('order_id', licInfo.orderId)
      // 회수 표시는 덮지 않는다 — expired로 바뀌면 다음 결제 성공 통지가 회수한 키를 되살린다
      .neq('status', 'revoked')
    if (licErr) siteLicenseError = licErr.message

    // 동기화 실패는 삼키지 않고 전파 → 500 → LS 재전송(멱등 비활성화라 재전송 안전)
    for (const lic of licInfo.licenses) {
      const found = await supaFindLicenseInAnyDb(lic.serialKey)
      if (found) {
        const p = found.db === 'geniework' ? 'geniework' : 'geniestock'
        await supaSetLicenseActive(lic.serialKey, false, p)
        console.log(`[LS Webhook] 결제 실패 → Supabase(${found.db}) 비활성화: ${maskSecret(lic.serialKey, 8)}`)
      } else {
        await updateLicenseStatus({ serialKey: lic.serialKey, status: '중지' })
        console.log(`[LS Webhook] 결제 실패 → Sheets 중지: ${maskSecret(lic.serialKey, 8)}`)
      }
    }
  }

  // 추천 커미션 반전(갱신 인보이스 대상). 실패한 갱신은 보통 적립 전이라 no-op이나, 매칭 시 reversed.
  await reverseCommissionsBySource('subscription_renewal', invoiceId)

  // 본체 상태를 못 바꿨으면 500으로 알린다 → 결제사 재전송(같은 값 UPDATE라 다시 받아도 안전)
  if (siteLicenseError) throw new Error(`결제 실패 라이선스 만료 처리 실패(본체): ${siteLicenseError}`)
}

// ─── subscription_paused / unpaused 핸들러 ───────────────────────────────────

async function handleSubscriptionStatusChange(payload: LSWebhookPayload, status: 'paused' | 'active') {
  const lsSubId = String(payload.data.id)
  const admin = createAdminClient()
  const { error } = await admin
    .from('subscriptions')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('lemon_squeezy_subscription_id', lsSubId)
  if (error) throw new Error(`구독 상태 변경 실패: ${error.message}`)
  console.log(`[LS Webhook] 구독 상태 변경 완료: ${lsSubId} → ${status}`)
}

// ─── order_refunded 핸들러 ────────────────────────────────────────────────────

/**
 * @함수명: deactivateExternalLicensesByLsOrder
 * @설명: 본체 orders/licenses 행이 없을 때, LS 주문번호로 라이선스 키를 되찾아
 *        외부 라이선스 DB(GenieStock 공유 / GenieWork 전용)에서 비활성화한다.
 *        본체 DB를 거치지 않으므로 주문 행이 지워진 뒤에도 환불된 키를 정지할 수 있다.
 *        어떤 실패도 예외로 올리지 않는다 — 환불 웹훅이 500으로 떨어져 재전송이
 *        폭주하는 것을 막기 위해서다(이번 39건 실패의 원인이 그것이었다).
 * @매개변수: lsOrderId - Lemon Squeezy 주문 ID
 * @반환값: 없음(항상 정상 종료)
 */
async function deactivateExternalLicensesByLsOrder(lsOrderId: string) {
  try {
    const rows = await fetchLsLicenseKeysForOrder(lsOrderId)
    if (rows.length === 0) {
      console.warn(`[LS Webhook] 환불 — LS에서 라이선스 키를 찾지 못해 외부 DB 비활성화 생략 (order_id=${lsOrderId})`)
      return
    }

    // ★ 소유권 대조 — 응답에 실린 주문 식별자가 이 환불 건과 일치하는 키만 정지시킨다.
    //   LS가 필터를 무시하거나 응답 형식이 바뀌면 무관한 고객의 키가 돌아올 수 있는데,
    //   본체 DB를 거치지 않는 경로라 그때 걸러줄 안전장치가 여기밖에 없다.
    //   주문 식별자가 없는 항목도 대조 불가로 보고 정지시키지 않는다.
    const keys = rows.filter((r) => r.orderId === lsOrderId).map((r) => r.key)
    const skipped = rows.length - keys.length
    if (skipped > 0) {
      console.warn(`[LS Webhook] 환불 — 주문 식별자가 일치하지 않아 ${skipped}개 키를 정지 대상에서 제외 (order_id=${lsOrderId}, 응답 ${rows.length}개 중 ${keys.length}개만 처리)`)
    }
    if (keys.length === 0) {
      console.warn(`[LS Webhook] 환불 — 대조를 통과한 키가 없어 외부 DB 비활성화 생략 (order_id=${lsOrderId})`)
      return
    }

    for (const key of keys) {
      try {
        const found = await supaFindLicenseInAnyDb(key)
        if (!found) {
          console.warn(`[LS Webhook] 환불 — 외부 DB에 없는 키라 비활성화 생략: ${maskSecret(key, 8)}`)
          continue
        }
        const p = found.db === 'geniework' ? 'geniework' : 'geniestock'
        await supaSetLicenseActive(key, false, p)
        console.log(`[LS Webhook] 환불 → Supabase(${found.db}) 비활성화(주문 미발견 경로): ${maskSecret(key, 8)}`)
      } catch (keyErr) {
        // 키 하나가 실패해도 나머지는 계속 처리한다.
        // 키 자체는 앞에서 가렸지만 오류 객체 안에도 키가 실릴 수 있다(중복키 오류·시트 요청 본문).
        console.error(`[LS Webhook] 환불 — 키 비활성화 실패(계속 진행): ${maskSecret(key, 8)}`, maskSecretsInText(String(keyErr)))
      }
    }
  } catch (err) {
    console.error(`[LS Webhook] 환불 — 외부 DB 비활성화 시도 중 오류(무시) (order_id=${lsOrderId}):`, maskSecretsInText(String(err)))
  }
}

async function handleOrderRefunded(payload: LSWebhookPayload) {
  const lsOrderId = String(payload.data.id)
  const admin = createAdminClient()

  // .single()을 쓰지 않는다: 주문이 0건이면 PostgREST가 에러를 내고 아래에서 그대로 throw되어
  // 웹훅이 500 → LS가 무한 재전송한다(실제로 13개 주문에 39건 실패가 쌓였다).
  // lemon_squeezy_order_id는 UNIQUE(003_orders_licenses.sql:12)라 최대 1행이므로 배열 첫 행이 곧 그 주문이다.
  const { data: updatedOrders, error } = await admin
    .from('orders')
    .update({ status: 'refunded' })
    .eq('lemon_squeezy_order_id', lsOrderId)
    .select('id')

  if (error) throw new Error(`환불 처리 실패: ${error.message}`)

  const order = updatedOrders?.[0] ?? null

  if (!order) {
    // 주문 미발견 — 재전송해도 영원히 성공할 수 없으므로 경고만 남기고 정상 종료(200)한다.
    // status는 'success'로 기록한다: 실패 알림(메일) 대상에서 제외하기 위한 경고 수준 기록이다.
    // (notification_logs.status는 success|failure만 허용 — 034_notification_logs.sql:14)
    console.warn(`[LS Webhook] 환불 대상 주문 없음 — 본체 주문·라이선스 갱신 건너뜀 (order_id=${lsOrderId})`)
    await logNotification({
      kind:   'webhook',
      status: 'success',
      event:  'order_refunded_order_not_found',
      target: lsOrderId,
    })
    // 본체에 행이 없어도 외부 라이선스 DB는 LS 주문번호로 키를 되찾아 정지할 수 있다.
    await deactivateExternalLicensesByLsOrder(lsOrderId)
    return
  }

  // 수량 N 주문이면 라이선스 N개 전부 revoke
  const { data: lics } = await admin
    .from('licenses')
    .update({ status: 'revoked' })
    .eq('order_id', order.id)
    .select('serial_key')

  await admin
    .from('subscriptions')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('order_id', order.id)

  console.log(`[LS Webhook] 환불 처리 완료: ${lsOrderId}`)

  // 동기화 실패는 삼키지 않고 전파 → 500 → LS 재전송(멱등 비활성화라 재전송 안전)
  for (const lic of lics ?? []) {
    if (!lic?.serial_key) continue
    const found = await supaFindLicenseInAnyDb(lic.serial_key)
    if (found) {
      const p = found.db === 'geniework' ? 'geniework' : 'geniestock'
      await supaSetLicenseActive(lic.serial_key, false, p)
      console.log(`[LS Webhook] 환불 → Supabase(${found.db}) 비활성화: ${maskSecret(lic.serial_key, 8)}`)
    } else {
      await updateLicenseStatus({ serialKey: lic.serial_key, status: '중지' })
      console.log(`[LS Webhook] Sheets 상태 중지 처리 완료: ${maskSecret(lic.serial_key, 8)}`)
    }
  }

  // 추천 커미션 반전(이미 paid면 클로백·음수잔액 금지+관리자 플래그). 스키마-누락 관용 없음.
  // order_refunded는 주문(첫 결제) 커미션을 대상으로 함 — source_type='order'로 좁힘.
  await reverseCommissionsBySource('order', lsOrderId)
}

// ─── 라이선스 생성 ────────────────────────────────────────────────────────────

/**
 * @함수명: createLicense
 * @설명: 주문/구독 완료 후 라이선스를 생성하고 이메일로 발송합니다.
 *        수량 N 주문이면 라이선스를 N개 발급합니다 (키 #1 = LS 발급 키 우선, 나머지 = 자체 생성).
 *        일반 제품: CoreZent에서 시리얼 키 자체 생성
 *        Pro 제품: LS에서 자동 발급한 라이선스 키를 API로 조회하여 사용
 *        Sheets G열에 Pro면 TRUE 기록.
 * @매개변수: quantity - 구매 수량 (기본 1, normalizeQuantity로 정규화된 값)
 * @매개변수: licenseTier - v2 옵션 행의 license_tier(우선). 비면 slug 파싱 tier로 fallback.
 */
async function createLicense(
  userId: string,
  orderId: string,
  productId: string,
  userEmail: string,
  userName: string,
  lsOrderId?: string,
  quantity: number = 1,
  licenseTier?: string | null,
) {
  const admin = createAdminClient()

  // 멱등성: 이 주문의 라이선스가 하나라도 있으면 전체 skip (웹훅 재전송 대비).
  // (기존 .single()은 N행에서 에러 → existing=null로 중복 발급 위험이 있어 limit(1)로 교체)
  const { data: existingRows } = await admin
    .from('licenses')
    .select('id')
    .eq('order_id', orderId)
    .limit(1)

  if (existingRows && existingRows.length > 0) {
    console.log(`[LS Webhook] 라이선스 이미 존재: ${existingRows[0].id}`)
    return
  }

  const { data: product } = await admin
    .from('products')
    .select('slug, name, max_devices, license_duration_days')
    .eq('id', productId)
    .single()

  // 분기 출처 = product.slug (표시명과 무관, 안정 식별자). slug={family}_{tier}_{interval}.
  const productSlug = (product?.slug ?? '').toLowerCase()

  // ─── Supabase 라이선스 분기 (GenieStock / GenieWork) ────────────────────
  // slug에 "geniestock"|"geniework" 포함 시 Supabase license_keys 에 등록.
  // Sheets append 는 스킵 (시트는 GeniePost 전용 — 절대 수정 금지).
  // CoreZent 내부 licenses 테이블에는 동일하게 INSERT (대시보드용).
  const supaSlug = isSupabaseProduct(productSlug)
  if (supaSlug) {
    // tier 결정: v2 옵션 행 license_tier 우선, 없으면 기존 slug 파싱 fallback(회귀 방지)
    const tier = normalizeTier(licenseTier)
      ?? (supaSlug === 'geniework'
        ? tierFromGenieWork(productSlug)
        : tierFromProductName(productSlug))
    if (!tier) {
      console.error(`[LS Webhook] ${supaSlug} tier 추출 실패 — 라이선스 미생성 (order_id=${lsOrderId ?? 'N/A'}, slug="${productSlug}", license_tier="${licenseTier ?? ''}")`)
      // 결제는 완료됐는데 tier 미결정으로 미발급 → 관리자 로그에 표면화(사일런트 실패 방지).
      // 원인: 옵션 행 license_tier 공란/오타 + 대표 slug에 tier 토큰 없음. 해당 옵션 행에 유효 tier 필요.
      await logNotification({
        kind:   'webhook',
        status: 'failure',
        event:  'license_tier_missing',
        target: lsOrderId ?? null,
        error:  `${supaSlug} 라이선스 미발급 — tier 미결정. license_tier="${licenseTier ?? ''}", slug="${productSlug}". 옵션 행에 유효 tier(1pc/3pc/5pc/10pc/lite/pro/max)를 입력하세요.`,
      })
      // 조용히 return하지 않고 throw → 웹훅 500 → LS 재전송. 옵션 행에 유효 tier를 입력하면
      // 재전송 시 정상 발급되어 자가 치유됨(멱등: 이 주문 라이선스 존재 시 상단에서 skip).
      throw new Error(`${supaSlug} 라이선스 tier 미결정 — 발급 중단 (order_id=${lsOrderId ?? 'N/A'}, license_tier="${licenseTier ?? ''}", slug="${productSlug}")`)
    }

    // 키 목록 구성: LS 자동 발급 키 우선(LS는 수량 무관 주문당 1개가 기본), 부족분은 자체 생성
    let lsKeys: string[] = []
    if (lsOrderId) {
      lsKeys = await fetchLsLicenseKeys(lsOrderId)
      if (lsKeys.length === 0) {
        console.warn(`[LS Webhook] ${supaSlug} LS 키 조회 실패 — 자체키 폴백(대시보드 자체키 표시 위험) (order_id=${lsOrderId})`)
      }
    }
    const keys: { key: string; fromLs: boolean }[] = []
    for (let i = 0; i < quantity; i++) {
      const lsKey = lsKeys[i]
      keys.push(lsKey ? { key: lsKey, fromLs: true } : { key: generateSerialKey(), fromLs: false })
    }

    // 만료일: 구독 갱신일 우선, 없으면 license_duration_days
    let gsExpiresAt: string | null = null
    const { data: gsLinkedSub } = await admin
      .from('subscriptions')
      .select('current_period_end')
      .eq('order_id', orderId)
      .single()
    if (gsLinkedSub?.current_period_end) {
      gsExpiresAt = gsLinkedSub.current_period_end
    } else if (product?.license_duration_days) {
      const d = new Date()
      d.setDate(d.getDate() + product.license_duration_days)
      gsExpiresAt = d.toISOString()
    }

    // ─── 라이선스 키 저장 (수량 N이면 키별 반복) ─────────────────────────────
    // geniework: "첫 키만" ls_order_id 기준 upsert (GW DB). license_key_created가 먼저 LS키
    //   stub을 만들었으면 그 LS키가 보존되고(finalKey=LS키) 여기선 tier/expires/buyer만 채운다.
    //   추가 키(#2~N)는 ls_order_id 없는 일반 INSERT — upsert/applyLsKeyForOrder의
    //   "ls_order_id당 1행(maybeSingle)" 가정이 그대로 유지된다.
    // geniestock: 기존 insert (공유 DB엔 ls_order_id 컬럼 없음 — ls_order_id 경로로 절대 안 보냄).
    const coreRows: Record<string, unknown>[] = []
    for (let i = 0; i < keys.length; i++) {
      let finalKey = keys[i].key
      let lemonKeyForCore: string | null = keys[i].fromLs ? keys[i].key : null
      try {
        if (supaSlug === 'geniework' && lsOrderId && i === 0) {
          const r = await supaUpsertLicenseForOrder({
            lsOrderId,
            licenseKey: finalKey,
            tier,
            buyerEmail: userEmail,
            expiresAt:  gsExpiresAt,
            source:     'lemon_squeezy',
            product:    'geniework',
          })
          finalKey = r.finalKey
          if (r.wasExisting) lemonKeyForCore = finalKey  // stub의 LS키 보존됨
          console.log(`[LS Webhook] geniework GW DB ${r.wasExisting ? '메타 갱신(LS키 보존)' : '신규 등록'} (order_id=${lsOrderId}, tier=${tier})`)
        } else {
          await supaInsertLicense({
            licenseKey: finalKey,
            tier,
            buyerEmail: userEmail,
            expiresAt:  gsExpiresAt,
            source:     'lemon_squeezy',
            product:    supaSlug,
          })
          console.log(`[LS Webhook] ${supaSlug} Supabase 등록 완료 (tier=${tier}, ${i + 1}/${keys.length})`)
        }
      } catch (supaErr) {
        console.error(`[LS Webhook] ${supaSlug} Supabase(license_keys) 등록 실패 (order_id=${lsOrderId ?? 'N/A'}, tier=${tier}):`, maskSecretsInText(String(supaErr)))
        // 결제는 끝났는데 앱이 인증에 쓰는 전용 DB에 키가 없다 = 고객이 제품을 못 쓴다.
        // 로그 한 줄로 끝내면 아무도 모른다 → 관리자 로그에 남긴다.
        // ★ throw하지 않는다: 재전송이 오면 licenses가 비어 멱등 가드를 통과해 이 루프가 다시 도는데,
        //   키 #2~N은 upsert가 아닌 일반 INSERT라 전용 DB에 키가 두 벌 생긴다.
        //   after(): 기록이 발급 경로를 붙잡지 않게 한다(이 파일의 다른 알림과 같은 방식).
        reportLicenseIssue({
          kind:   'webhook',
          status: 'failure',
          event:  'license_key_store_failed',
          target: lsOrderId ?? null,
          error:  `${supaSlug} 전용 DB(license_keys) 등록 실패 — 고객이 앱에서 인증할 수 없습니다. `
                + `키 ${i + 1}/${keys.length}(${finalKey.slice(0, 8)}…), tier=${tier}. `
                + `해당 키를 전용 DB에 수동 등록(tier·expires_at 기재, is_active=true)해야 합니다 — `
                + `같은 ls_order_id 행이 이미 있으면 새로 넣지 말고 그 행을 그렇게 UPDATE. 사유: ${maskSecretsInText(String(supaErr))}`,
        })
      }

      const row: Record<string, unknown> = {
        user_id:    userId,
        order_id:   orderId,
        product_id: productId,
        serial_key: finalKey,
        status:     'active',
        max_devices: product?.max_devices ?? null,
        expires_at: gsExpiresAt,
      }
      if (lemonKeyForCore) row.lemon_squeezy_license_key = lemonKeyForCore
      coreRows.push(row)
    }

    // CoreZent 내부 licenses 테이블에도 INSERT (대시보드 표시용) — N행 단일 문장(원자적)
    const { error: gsLicErr } = await admin.from('licenses').insert(coreRows)
    if (gsLicErr) {
      console.error(`[LS Webhook] ${supaSlug} CoreZent licenses INSERT 실패 — 대시보드 미표시 (order_id=${lsOrderId ?? 'N/A'}): ${maskSecretsInText(gsLicErr.message)}`)
      // 전용 DB에는 키가 들어갔는데 본체에 없으면 "앱은 되는데 대시보드에 안 보이는" 상태로 끝난다.
      // 고객은 키를 못 찾고 문의가 오는데 서버 기록엔 아무 신호가 없던 자리다.
      // ★ throw하지 않는 이유는 위 catch와 같다(재전송 시 전용 DB 키 중복).
      reportLicenseIssue({
        kind:   'webhook',
        status: 'failure',
        event:  'license_dashboard_missing',
        target: lsOrderId ?? null,
        error:  `${supaSlug} 본체 licenses 저장 실패 — 전용 DB에는 키가 있으나 고객 대시보드에 안 보입니다. `
              + `키 ${coreRows.length}개(${coreRows.map((r) => String(r.serial_key).slice(0, 8)).join(', ')}…), tier=${tier}. `
              + `licenses 테이블에 수동 등록이 필요합니다. 사유: ${maskSecretsInText(gsLicErr.message)}`,
      })
    }

    // 키 이메일은 서버가 보내지 않는다 — geniestock·geniework는 LemonSqueezy
    // "License keys" 기능 ON이라 LS가 자체 키를 구매자에게 직접 이메일로 발송한다.
    // 서버도 보내면 이메일 2통(중복)이 되므로 서버 발송 제거.
    // (키 생성·supaInsertLicense·CoreZent licenses 기록은 위에서 그대로 수행됨.)

    // Sheets append SKIP (Supabase 경로는 시트 사용 안 함)
    return
  }

  // ─── GeniePost 경로 (Google Sheets) — Sheets 로직 절대 수정 금지 ──────────
  // slug 기반 라이선스 방식 판별 (표시명과 무관 — slug={family}_{tier}_{interval})
  // GeniePost(일반)만 CoreZent 자체 시리얼 키 생성, 나머지(Pro + 모든 신규 상품)는 LS 자동 발급 키 사용
  const isPro = !productSlug.includes('geniepost') || productSlug.includes('pro')
  // isPro === true: LS 라이선스 사용 (Pro 및 모든 신규 상품)
  // isPro === false: GeniePost 일반만 자체 생성

  // 키 목록 구성: Pro/신규 상품은 LS 발급 키 우선(LS는 수량 무관 주문당 1개가 기본),
  // 부족분·GeniePost 일반은 자체 시리얼 키 생성 (기존 행·같은 배치 내 충돌 시 재시도)
  let lsKeys: string[] = []
  if (isPro && lsOrderId) {
    lsKeys = await fetchLsLicenseKeys(lsOrderId)
    if (lsKeys.length > 0) {
      console.log(`[LS Webhook] LS 라이선스 키 조회 완료: ${lsKeys.length}개`)
    } else {
      console.warn(`[LS Webhook] LS 키 조회 실패 — 자체키 폴백(대시보드 자체키 표시 위험) (order_id=${lsOrderId})`)
    }
  }

  const keys: { key: string; fromLs: boolean }[] = []
  for (let i = 0; i < quantity; i++) {
    const lsKey = isPro ? lsKeys[i] : undefined
    if (lsKey) {
      keys.push({ key: lsKey, fromLs: true })
      continue
    }
    let sk = generateSerialKey()
    for (let t = 0; t < 5; t++) {
      const inBatch = keys.some((k) => k.key === sk)
      const { data: dup } = await admin
        .from('licenses')
        .select('id')
        .eq('serial_key', sk)
        .maybeSingle()
      if (!dup && !inBatch) break
      sk = generateSerialKey()
    }
    keys.push({ key: sk, fromLs: false })
  }

  // 만료일: 구독인 경우 subscription.current_period_end 사용, 아니면 license_duration_days
  let expiresAt: string | null = null

  // 먼저 이 주문에 연결된 구독의 갱신일 확인
  const { data: linkedSub } = await admin
    .from('subscriptions')
    .select('current_period_end')
    .eq('order_id', orderId)
    .single()

  if (linkedSub?.current_period_end) {
    expiresAt = linkedSub.current_period_end
  } else if (product?.license_duration_days) {
    const d = new Date()
    d.setDate(d.getDate() + product.license_duration_days)
    expiresAt = d.toISOString()
  }

  // 라이선스 N행 단일 INSERT (원자적 — 부분 생성 상태가 남지 않음)
  const licenseRows = keys.map(({ key, fromLs }) => {
    const row: Record<string, unknown> = {
      user_id: userId,
      order_id: orderId,
      product_id: productId,
      serial_key: key,
      status: 'active',
      max_devices: product?.max_devices ?? null,
      expires_at: expiresAt,
    }
    if (fromLs) row.lemon_squeezy_license_key = key
    return row
  })

  const { data: inserted, error: licErr } = await admin
    .from('licenses')
    .insert(licenseRows)
    .select('id')

  if (licErr || !inserted || inserted.length === 0) {
    throw new Error(`라이선스 생성 실패: ${licErr?.message}`)
  }

  console.log(`[LS Webhook] 라이선스 생성 완료: ${inserted.length}개 (${maskSecret(keys[0].key, 8)})${isPro ? ' [Pro]' : ''}`)

  // 주문 확인 이메일 발송 (키 N개면 한 통에 모두 표시)
  try {
    await sendEmail({
      to: userEmail,
      subject: keys.length > 1
        ? `Your ${product?.name ?? 'CoreZent'} License Keys (${keys.length})`
        : `Your ${product?.name ?? 'CoreZent'} License Key`,
      html: orderConfirmationEmailHtml({
        userName,
        productName: product?.name ?? 'CoreZent Product',
        serialKeys: keys.map((k) => k.key),
      }),
    })
    console.log(`[LS Webhook] 주문 확인 이메일 발송: ${userEmail}`)
  } catch (mailErr) {
    console.error('[LS Webhook] 이메일 발송 실패:', maskSecretsInText(String(mailErr)))
  }

  // Google Sheets 라이선스 행 추가 — 키별 1행 (상태 '활성', Pro면 G열 TRUE)
  for (const { key } of keys) {
    try {
      await appendLicenseRow({
        email: userEmail,
        serialKey: key,
        expiresAt,
        isPro,
        status: '활성',
      })
      console.log(`[LS Webhook] Sheets 라이선스 기입 완료: ${maskSecret(key, 8)} (isPro: ${isPro})`)
    } catch (sheetsErr) {
      // 시트 기입 오류 객체에는 보낸 행(=라이선스 키)이 그대로 실려 있을 수 있다. 사유만 남긴다.
      console.error('[LS Webhook] Sheets 기입 실패:', maskSecretsInText(String(sheetsErr)))
    }
  }
}

// ─── 상태값 변환 ─────────────────────────────────────────────────────────────

function mapLSSubStatus(lsStatus: string): string {
  const map: Record<string, string> = {
    active:   'active',
    paused:   'paused',
    cancelled: 'cancelled',
    expired:  'expired',
    past_due: 'active',
    trialing: 'active',
    unpaid:   'paused',
  }
  return map[lsStatus] ?? 'active'
}
