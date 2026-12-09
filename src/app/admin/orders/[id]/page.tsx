/**
 * @파일: admin/orders/[id]/page.tsx
 * @설명: 관리자 주문 상세 — 주문↔사용자↔상품↔라이선스↔구독을 한 화면에 조인해 표시.
 *        금액은 lib/money.formatMoney(통화 최소단위 → 통화 표기), 라이선스 키는 마스킹, 없는 필드는 "—".
 *        수량·할인 금액은 038 마이그레이션 컬럼(quantity·discount_amount) 표시.
 *        스키마에 없는 항목(결제수단)은 "—"로 둔다.
 */

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatMoney } from '@/lib/money'
import OrderActions from './OrderActions'
import OrgInfoSection from './OrgInfoSection'
import ResendLicenseButton from './ResendLicenseButton'
import PageContainer from '@/components/common/PageContainer'
import { requireAdminPage } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'

export const metadata = { title: '주문 상세' }

/** 날짜+시각 표기 (없으면 "—") */
function fmtDateTime(d: string | null): string {
  if (!d) return '—'
  return new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/** 라이선스 키 마스킹 — 앞 8자만 노출 (기존 마스킹 관습과 동일) */
function maskKey(key: string | null): string {
  if (!key) return '—'
  return key.length > 8 ? `${key.slice(0, 8)}…` : key
}

const ORDER_STATUS: Record<string, { label: string; cls: string }> = {
  paid:      { label: '결제됨',   cls: 'text-ok bg-ok-soft border-ok/20' },
  pending:   { label: '대기 중',  cls: 'text-caution bg-caution-soft border-caution/20' },
  refunded:  { label: '환불됨',   cls: 'text-info bg-info-soft border-info/20' },
  cancelled: { label: '취소됨',   cls: 'text-danger bg-danger-soft border-danger/20' },
}

const SUB_STATUS: Record<string, string> = {
  active: '활성', paused: '일시정지', cancelled: '취소됨', expired: '만료됨',
}

const LICENSE_STATUS: Record<string, string> = {
  active: '활성', expired: '만료', revoked: '해지',
}

/** 라벨:값 한 줄 */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 py-2.5 border-b border-rule/60 last:border-0">
      <span className="text-xs text-ink-faint pt-0.5">{label}</span>
      <span className="text-sm text-ink break-all">{children}</span>
    </div>
  )
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()
  const { id } = await params
  const admin = createAdminClient()

  // 같은 주문을 칸 묶음 셋으로 나눠 읽는다 — 차례로 읽으면 DB 왕복이 세 번이라 함께 읽는다.
  // 수량·할인(038 마이그레이션 컬럼)·기관 구매 정보(061)는 별도 best-effort 조회 — 웹훅과 동일한 내성.
  // 마이그레이션 미적용이어도 상세 페이지 자체는 뜨고, 수량은 "—"·할인 행은 숨김, 기관 정보는 안내만 보인다.
  const [{ data: order }, { data: extraCols }, { data: orgCols, error: orgColsErr }] = await Promise.all([
    admin
      .from('orders')
      .select('id, user_id, product_price_id, bundle_id, lemon_squeezy_order_id, status, amount, currency, created_at')
      .eq('id', id)
      .single(),
    admin.from('orders').select('quantity, discount_amount, payment_method').eq('id', id).maybeSingle(),
    admin.from('orders').select('org_name, org_biz_reg_no, org_contact_name, tax_invoice_no').eq('id', id).maybeSingle(),
  ])

  if (!order) notFound()

  let orderQuantity: number | null = null
  let discountAmount = 0
  let paymentMethod: string | null = null
  if (extraCols) {
    orderQuantity = (extraCols.quantity as number) ?? null
    discountAmount = Number(extraCols.discount_amount ?? 0)
    paymentMethod = (extraCols.payment_method as string) ?? null
  }

  let orgInfo: { orgName: string; orgBizRegNo: string; orgContactName: string; taxInvoiceNo: string } | null = null
  if (!orgColsErr && orgCols) {
    orgInfo = {
      orgName:        (orgCols.org_name as string) ?? '',
      orgBizRegNo:    (orgCols.org_biz_reg_no as string) ?? '',
      orgContactName: (orgCols.org_contact_name as string) ?? '',
      taxInvoiceNo:   (orgCols.tax_invoice_no as string) ?? '',
    }
  }

  // 연관 데이터 병렬 조회
  const [profileRes, authRes, priceRes, licRes, subRes] = await Promise.all([
    admin.from('profiles').select('name').eq('id', order.user_id).single(),
    admin.auth.admin.getUserById(order.user_id as string),
    order.product_price_id
      ? admin.from('product_prices').select('interval, type, products(name, slug)').eq('id', order.product_price_id).single()
      : Promise.resolve({ data: null }),
    admin.from('licenses').select('id, serial_key, status, expires_at, products(name, slug)').eq('order_id', id),
    admin.from('subscriptions')
      .select('status, billing_interval, current_period_start, current_period_end, cancel_at_period_end, lemon_squeezy_subscription_id')
      .eq('order_id', id),
  ])

  const name = profileRes.data?.name ?? '—'
  const email = authRes.data?.user?.email ?? '—'
  const priceInfo = priceRes.data as unknown as { interval: string | null; type: string | null; products: { name: string; slug: string } | null } | null
  const product = priceInfo?.products ?? null
  const productName = product?.name ?? (order.bundle_id ? '번들 주문' : '—')
  const licenses = (licRes.data ?? []) as unknown as Array<{ id: string; serial_key: string; status: string; expires_at: string | null; products: { name: string; slug: string } | null }>
  const subscription = (subRes.data ?? [])[0] as
    | { status: string; billing_interval: string | null; current_period_start: string | null; current_period_end: string | null; cancel_at_period_end: boolean; lemon_squeezy_subscription_id: string | null }
    | undefined

  const shortId = (order.id as string).slice(0, 8).toUpperCase()
  const badge = ORDER_STATUS[order.status as string] ?? { label: order.status as string, cls: 'text-ink-soft bg-paper-shade border-rule' }

  return (
    <PageContainer variant="admin">
      <div className="max-w-3xl space-y-6">
        {/* 헤더 */}
        <div>
          <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm text-ink-faint hover:text-ink transition-colors">
            <ArrowLeft size={14} /> 주문 목록
          </Link>
          <div className="flex items-center gap-3 mt-3">
            <h1 className="text-2xl font-bold text-ink font-serif">주문 #{shortId}</h1>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${badge.cls}`}>{badge.label}</span>
          </div>
        </div>

        {/* 주문자 */}
        <section className="border border-rule bg-paper-raised rounded-card p-5">
          <h2 className="text-sm font-semibold text-ink mb-2">주문자</h2>
          <Row label="이름">{name}</Row>
          <Row label="이메일">{email}</Row>
        </section>

        {/* 주문 정보 */}
        <section className="border border-rule bg-paper-raised rounded-card p-5">
          <h2 className="text-sm font-semibold text-ink mb-2">주문 정보</h2>
          <Row label="상품">
            {productName}
            {product?.slug && <span className="text-ink-faint ml-2 font-mono text-xs">{product.slug}</span>}
          </Row>
          <Row label="수량">{orderQuantity ?? '—'}</Row>
          <Row label="금액">{formatMoney(order.amount as number, order.currency as string)}</Row>
          {discountAmount > 0 && (
            <Row label="할인">
              <span className="text-ok">-{formatMoney(discountAmount, order.currency as string)}</span>
              <span className="text-ink-faint ml-2 text-xs">할인코드 적용 (금액은 할인 반영가)</span>
            </Row>
          )}
          <Row label="통화">{(order.currency as string) ?? '—'}</Row>
          <Row label="결제수단">{paymentMethod === 'bank_transfer' ? '계좌이체' : paymentMethod === 'card' ? '카드' : '—'}</Row>
          <Row label="결제사 주문 번호"><span className="font-mono text-xs">{(order.lemon_squeezy_order_id as string) ?? '—'}</span></Row>
          <Row label="주문일시">{fmtDateTime(order.created_at as string)}</Row>
          <Row label="상태">{badge.label}</Row>
        </section>

        {/* 기관 구매 정보 — 전부 선택 입력. 061 미적용이면 안내만(화면은 정상) */}
        {orgInfo ? (
          <OrgInfoSection orderId={order.id as string} initial={orgInfo} />
        ) : (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-1">기관 구매 정보</h2>
            <p className="text-xs text-ink-faint">
              기관 정보 칸이 아직 준비되지 않았습니다. supabase/migrations/061_orders_org_info.sql 을 적용하면 여기서 입력할 수 있습니다.
            </p>
          </section>
        )}

        {/* 주문 처리 — 환불/구독취소 (실제 결제/구독 반영) */}
        <OrderActions
          orderId={order.id as string}
          orderStatus={order.status as string}
          hasLsOrderId={Boolean(order.lemon_squeezy_order_id)}
          amountLabel={formatMoney(order.amount as number, order.currency as string)}
          canCancelSub={!!subscription && (subscription.status === 'active' || subscription.status === 'paused')}
        />

        {/* 발급 라이선스 */}
        <section className="border border-rule bg-paper-raised rounded-card p-5">
          <h2 className="text-sm font-semibold text-ink mb-2">발급 라이선스</h2>
          {licenses.length === 0 ? (
            <p className="text-sm text-ink-faint py-2">발급된 라이선스가 없습니다.</p>
          ) : (
            licenses.map((lic) => (
              <div key={lic.id} className="grid grid-cols-[120px_1fr] gap-3 py-2.5 border-b border-rule/60 last:border-0">
                {/* 지니워크 키는 앱 DB 화면(개인 라이선스)으로 연결 — 키 앞 8자로 거른다(전체 키는 주소에 싣지 않음) */}
                {lic.products?.slug === 'geniework' && lic.serial_key ? (
                  <Link href={`/admin/gw-keys?q=${encodeURIComponent(lic.serial_key.slice(0, 8))}`} title="개인 라이선스(앱 DB)에서 이 키 보기" className="text-xs text-pen pt-0.5 font-mono underline underline-offset-2 hover:text-pen-dark">{maskKey(lic.serial_key)}</Link>
                ) : (
                  <span className="text-xs text-ink-faint pt-0.5 font-mono">{maskKey(lic.serial_key)}</span>
                )}
                <span className="text-sm text-ink">
                  {lic.products?.name ?? '—'}
                  <span className="text-ink-faint ml-2 text-xs">{LICENSE_STATUS[lic.status] ?? lic.status}</span>
                  {lic.expires_at && (
                    <span className="text-ink-faint ml-2 text-xs">· 만료 {fmtDateTime(lic.expires_at)}</span>
                  )}
                </span>
              </div>
            ))
          )}
          {/* 계좌이체 지니워크 주문 — 앱 등록 재확인 + 안내 메일 다시 보내기 */}
          {paymentMethod === 'bank_transfer' && order.status === 'paid'
            && (product?.slug ?? '').toLowerCase().includes('geniework') && (
            <ResendLicenseButton orderId={order.id as string} hasKeys={licenses.length > 0} />
          )}
        </section>

        {/* 구독 (있을 때만) */}
        {subscription && (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-2">구독</h2>
            <Row label="구독 상태">
              {SUB_STATUS[subscription.status] ?? subscription.status}
              {subscription.cancel_at_period_end && <span className="text-caution ml-2 text-xs">기간 말 취소 예약</span>}
            </Row>
            <Row label="주기">{subscription.billing_interval === 'annual' ? '연간' : subscription.billing_interval === 'monthly' ? '월간' : '—'}</Row>
            <Row label="시작일">{fmtDateTime(subscription.current_period_start)}</Row>
            <Row label="갱신일">{fmtDateTime(subscription.current_period_end)}</Row>
            <Row label="결제사 구독 번호"><span className="font-mono text-xs">{subscription.lemon_squeezy_subscription_id ?? '—'}</span></Row>
          </section>
        )}
      </div>
    </PageContainer>
  )
}
