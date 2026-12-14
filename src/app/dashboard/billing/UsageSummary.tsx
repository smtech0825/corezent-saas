/**
 * @컴포넌트: UsageSummary
 * @설명: 결제 화면 맨 위 「지금 이용 중」 요약 상자(서버 컴포넌트) — 2026-12-14 수정계획 4-12(대표님 승인 시안).
 *        이용 중인 것마다 상자 하나: 제목(제품 · 옵션) + 상태 배지 + [결제수단 변경](카드 구독만),
 *        아래 세 칸 = 다음 결제 · 결제 방법 · 이용 기간.
 *        - 구독: 파생 상태 active · cancelling · paused(lib/subscription-status 단일 출처)
 *        - 구독 없는 구매(계좌이체 등): 이 주문의 쓸 수 있는 라이선스 기한 — 라이선스가 없으면 상자를 그리지 않는다
 *        ★ DB 값만 쓴다(결제 회사와 무관). 다음 결제 금액은 쓰지 않는다 — 실제 카드 결제 금액이 요금표와
 *          몇 원씩 달라(예: 9,905원) 틀린 금액을 보여 줄 수 있다. 실제 낸 금액은 아래 표에 있다.
 *        이용 중인 것이 없으면 아무것도 그리지 않는다.
 */

import { createClient } from '@/lib/supabase/server'
import { deriveSubStatus, type SubDisplayStatus } from '@/lib/subscription-status'
import { payLabel } from './billing-status'
import PaymentMethodButton from './PaymentMethodButton'

/** 상자 한 개 */
interface Item {
  key: string
  title: string
  badge: { text: string; tone: 'ok' | 'caution' }
  next: string
  method: string
  until: string
  /** 결제수단 변경 버튼을 붙일 구독 id(카드 구독만) */
  paySubId?: string
}

const TONE = {
  ok: 'text-ok bg-ok-soft border-ok/20',
  caution: 'text-caution bg-caution-soft border-caution/20',
} as const

/** 한국 날짜 — 「2027년 1월 14일」 */
function kDate(d: string | null | undefined): string {
  if (!d) return ''
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' })
}

/** PostgREST 조인이 객체 또는 배열로 오는 것을 하나로 */
function one<T>(v: unknown): T | null {
  return (Array.isArray(v) ? v[0] : v) as T | null
}

type Price = { interval?: string | null; option_axis1_label?: string | null; option_axis2_label?: string | null; products?: unknown } | null

/** 제목 — 「지니워크 · 월간 · 1PC용」 */
function titleOf(pp: Price): string {
  const p = one<{ name?: string }>(pp?.products)
  const name = (p?.name ?? '').split(':')[0].trim() || 'CoreZent 제품'
  return [name, pp?.option_axis1_label, pp?.option_axis2_label].filter(Boolean).join(' · ')
}

/** 이용 중 요약 */
export default async function UsageSummary({ userId }: { userId: string }) {
  const supabase = await createClient()
  const PRICE = 'interval, option_axis1_label, option_axis2_label, products(name)'

  const [{ data: subs }, { data: lics }] = await Promise.all([
    supabase.from('subscriptions')
      .select(`id, order_id, status, cancel_at_period_end, current_period_end, billing_interval, lemon_squeezy_subscription_id, product_prices(${PRICE})`)
      .eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('licenses')
      .select(`order_id, status, expires_at, orders(payment_method, product_prices(${PRICE}))`)
      .eq('user_id', userId).eq('status', 'active'),
  ])

  const items: Item[] = []
  const subOrderIds = new Set<string>()

  for (const s of subs ?? []) {
    if (s.order_id) subOrderIds.add(s.order_id as string)
    const kind: SubDisplayStatus = deriveSubStatus(s)
    if (kind !== 'active' && kind !== 'cancelling' && kind !== 'paused') continue
    const end = kDate(s.current_period_end as string | null)
    const every = s.billing_interval === 'annual' ? '매년 자동' : '매월 자동'
    items.push({
      key: s.id as string,
      title: titleOf(one<Price>(s.product_prices)),
      badge: kind === 'active' ? { text: '자동 결제 중', tone: 'ok' }
        : kind === 'cancelling' ? { text: '해지 예약', tone: 'caution' }
        : { text: '일시 정지', tone: 'caution' },
      next: kind === 'active' ? (end || '—') : kind === 'cancelling' ? '없음 (해지 예약)' : '일시 정지 중',
      method: kind === 'active' ? `신용카드 (${every})` : '신용카드',
      until: end ? `${end}까지` : '—',
      paySubId: s.lemon_squeezy_subscription_id ? (s.id as string) : undefined,
    })
  }

  // 구독 없는 구매 — 주문마다 하나, 기한은 그 주문의 쓸 수 있는 키 중 가장 늦은 날
  const now = Date.now()
  const byOrder = new Map<string, { exp: string | null; method: string; pp: Price }>()
  for (const l of lics ?? []) {
    const oid = l.order_id as string | null
    if (!oid || subOrderIds.has(oid)) continue
    const exp = l.expires_at as string | null
    if (exp && new Date(exp).getTime() <= now) continue
    const o = one<{ payment_method?: string | null; product_prices?: unknown }>(l.orders)
    const prev = byOrder.get(oid)
    const later = !prev ? exp : (prev.exp === null || exp === null) ? null : (exp > prev.exp ? exp : prev.exp)
    byOrder.set(oid, { exp: later, method: o?.payment_method ?? 'card', pp: one<Price>(o?.product_prices) })
  }
  for (const [oid, v] of byOrder) {
    const span = v.pp?.interval === 'annual' ? ' (1년)' : v.pp?.interval === 'monthly' ? ' (1개월)' : ''
    items.push({
      key: oid,
      title: titleOf(v.pp),
      badge: { text: '이용 중', tone: 'ok' },
      next: '자동 결제 없음',
      method: `${payLabel(v.method)}${span}`,
      until: v.exp ? `${kDate(v.exp)}까지` : '기한 없음',
    })
  }

  if (items.length === 0) return null

  return (
    <section className="mb-8">
      <h2 className="text-sm font-semibold text-ink mb-3">지금 이용 중</h2>
      <div className="flex flex-col gap-3">
        {items.map((it) => (
          <div key={it.key} className="bg-paper-raised border border-rule rounded-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-sm font-semibold text-ink">{it.title}</span>
                <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border shrink-0 ${TONE[it.badge.tone]}`}>{it.badge.text}</span>
              </div>
              {it.paySubId && <PaymentMethodButton subscriptionId={it.paySubId} />}
            </div>
            <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3">
              <Fact label="다음 결제" value={it.next} strong />
              <Fact label="결제 방법" value={it.method} />
              <Fact label="이용 기간" value={it.until} />
            </dl>
          </div>
        ))}
      </div>
    </section>
  )
}

/** 세 칸 중 한 칸 */
function Fact({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className={`mt-0.5 text-sm tabular-nums ${strong ? 'font-semibold text-ink' : 'text-ink'}`}>{value}</dd>
    </div>
  )
}
