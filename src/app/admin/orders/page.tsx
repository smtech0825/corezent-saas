/**
 * @파일: admin/orders/page.tsx
 * @설명: 관리자 주문 관리 — 서버에서 전체 데이터 수집 후 클라이언트로 전달
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { sumAndFormat, DEFAULT_CURRENCY } from '@/lib/money'
import OrderTable from './OrderTable'
import type { Order } from './OrderTable'
import { requireAdminPage } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'

export const metadata = { title: '주문 관리' }

/** 주소로 받을 수 있는 상태 조건 — 목록의 상태 고르기 값과 같다(개요 「입금 확인 대기」가 pending_deposit으로 연다) */
const STATUS_VALUES = ['paid', 'pending_deposit', 'pending', 'refunded', 'cancelled']

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; from?: string; to?: string }> }) {
  await requireAdminPage()
  const adminClient = createAdminClient()

  // subscriptions JOIN — current_period_end(만료일) + billing_interval(Period),
  // product_prices JOIN — 상품명 + 선택 옵션(축1/축2 라벨) 함께 조회
  const { data: orders } = await adminClient
    .from('orders')
    .select('id, user_id, amount, currency, status, created_at, payment_method, depositor_email, deposit_expires_at, deposit_confirmed_at, subscriptions(current_period_end, billing_interval), product_prices(option_axis1_label, option_axis2_label, products(name))')
    .order('created_at', { ascending: false })

  let emailMap: Map<string, string> = new Map()
  try {
    const { data: { users: authUsers } } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
    emailMap = new Map(authUsers.map((u) => [u.id, u.email ?? '']))
  } catch { /* 무시 */ }

  // 구매자 이름(profiles.name) — 이메일과 함께 표시(대체 아님)
  const userIds = [...new Set((orders ?? []).map((o) => o.user_id as string).filter(Boolean))]
  const nameMap = new Map<string, string>()
  if (userIds.length > 0) {
    const { data: profs } = await adminClient.from('profiles').select('id, name').in('id', userIds)
    ;(profs ?? []).forEach((p) => nameMap.set(p.id as string, (p.name as string) ?? ''))
  }

  type SubInfo = { current_period_end: string | null; billing_interval: string | null }

  const list: Order[] = (orders ?? []).map((o) => {
    const subs = ((o as Record<string, unknown>).subscriptions as SubInfo[] | null)
    // product_prices(→products) 는 to-one 이지만 PostgREST가 객체/배열로 줄 수 있어 방어적으로 처리
    const ppRaw = (o as Record<string, unknown>).product_prices
    const pp = (Array.isArray(ppRaw) ? ppRaw[0] : ppRaw) as
      { option_axis1_label?: string | null; option_axis2_label?: string | null; products?: unknown } | null
    const prodRaw = pp?.products
    const prod = (Array.isArray(prodRaw) ? prodRaw[0] : prodRaw) as { name?: string } | null
    const optionParts = [pp?.option_axis1_label, pp?.option_axis2_label].filter(Boolean)
    return {
      id:         o.id as string,
      shortId:    (o.id as string).slice(0, 8).toUpperCase(),
      email:      emailMap.get(o.user_id as string) ?? '—',
      name:       nameMap.get(o.user_id as string) ?? '',
      productName: prod?.name ?? '',
      option:     optionParts.join(' · '),
      amount:     (o.amount as number) ?? 0,
      currency:   (o.currency as string) ?? DEFAULT_CURRENCY,
      status:     o.status as string,
      created_at: o.created_at as string,
      // subscriptions.current_period_end → 만료일
      expires_at: subs?.[0]?.current_period_end ?? null,
      // subscriptions.billing_interval → Period (monthly | annual | null)
      period:     subs?.[0]?.billing_interval ?? null,
      // 계좌이체 대조용(044) — 카드 주문은 기본 'card'
      paymentMethod:  ((o as Record<string, unknown>).payment_method as string) ?? 'card',
      depositorEmail: ((o as Record<string, unknown>).depositor_email as string) ?? null,
      depositExpiresAt: ((o as Record<string, unknown>).deposit_expires_at as string) ?? null,
    }
  })

  // 주문 금액(amount)은 통화의 최소단위 정수 — 합산·표기는 lib/money 한 곳에서만 한다.
  // 통화가 섞여 있으면 하나로 합치지 않고 통화별로 나란히 표시한다(합친 숫자는 뜻이 없다).
  const totalRevenueLabel = sumAndFormat(list.filter((o) => o.status === 'paid'))

  // 주소의 조건(상태·기간) — 허용 값·날짜 모양만 받는다
  const { status, from, to } = await searchParams
  const initialStatus = status && STATUS_VALUES.includes(status) ? status : ''
  const initialFrom = from && DATE_RE.test(from) ? from : ''
  const initialTo = to && DATE_RE.test(to) ? to : ''

  return (
    <OrderTable
      orders={list}
      totalRevenueLabel={totalRevenueLabel}
      initialStatus={initialStatus}
      initialFrom={initialFrom}
      initialTo={initialTo}
    />
  )
}
