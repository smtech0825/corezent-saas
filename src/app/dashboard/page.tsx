/**
 * @파일: dashboard/page.tsx
 * @설명: 대시보드 개요 — 「내 프로그램」 상자(키·내려받기·입금 대기, _components/MyPrograms.tsx),
 *        시작하기 체크리스트, 활성 구독, 최근 주문.
 *        2026-12-14 수정계획 4-1: 숫자 카드 3장과 위쪽 안내 띠 3종을 「내 프로그램」 상자가 대신한다.
 */

import { createClient } from '@/lib/supabase/server'
import { formatMoney } from '@/lib/money'
import { deriveSubStatus, isActiveSub } from '@/lib/subscription-status'
import Link from 'next/link'
import OnboardingChecklist from './OnboardingChecklist'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import MyPrograms from './_components/MyPrograms'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '대시보드',
}

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const [
    { data: allSubs },
    { data: orders },
    { data: userLicenses },
    { count: downloadedCount },
    { count: activeLicenseCount },
  ] = await Promise.all([
    // 활성 집계는 파생 상태(active|cancelling)로 판정하므로 전체 구독을 가져와 JS에서 필터.
    // (기존엔 status='active' + limit(3) 배열 길이를 카운트로 써서 3으로 상한 걸리는 버그가 있었음)
    supabase
      .from('subscriptions')
      .select('id, order_id, status, cancel_at_period_end, billing_interval, current_period_start, current_period_end, product_price_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('orders')
      .select('id, amount, currency, status, created_at, product_price_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(5),
    // "알 수 없음" 폴백용 — order_id→제품명 (라이선스는 product_id NOT NULL)
    supabase
      .from('licenses')
      .select('order_id, products(name)')
      .eq('user_id', user.id),
    // 온보딩 ① 다운로드 자동 판정 — 다운로드 기록(last_downloaded_version)이 있는 라이선스 수
    supabase
      .from('licenses')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .not('last_downloaded_version', 'is', null),
    // 시작하기 체크리스트용 — 쓸 수 있는(활성) 라이선스 수. 화면에 숫자로 표시하지 않는다.
    supabase
      .from('licenses')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('status', 'active'),
  ])

  // 활성 구독 = 파생 상태 active|cancelling (단일 출처). 목록은 최근 3개만 표시.
  const activeSubs = (allSubs ?? []).filter((s: any) => isActiveSub(s))
  const subscriptions = activeSubs.slice(0, 3)

  // product_price_id로 제품명 조회
  const priceIds = [...new Set([
    ...activeSubs.map((s: any) => s.product_price_id),
    ...(orders ?? []).map((o: any) => o.product_price_id),
  ].filter(Boolean))]

  const priceNameMap = new Map<string, string>()
  if (priceIds.length > 0) {
    const { data: prices } = await supabase
      .from('product_prices')
      .select('id, products(name)')
      .in('id', priceIds)
    ;(prices ?? []).forEach((pp: any) => {
      priceNameMap.set(pp.id, pp.products?.name ?? 'CoreZent 제품')
    })
  }

  // order_id→제품명 폴백 맵 (product_price_id로 못 구한 구독/주문 보완)
  const productNameByOrderId = new Map<string, string>()
  ;(userLicenses ?? []).forEach((l: any) => {
    if (l.order_id && l.products?.name) productNameByOrderId.set(l.order_id, l.products.name)
  })

  const name = user.user_metadata?.name ?? user.email?.split('@')[0] ?? '회원'

  const activeLicenses = activeLicenseCount ?? 0

  function fmtDate(d: string | null) {
    if (!d) return '—'
    return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <PageContainer variant="dashboard">
      {/* 헤더 */}
      <div className="mb-8">
        {/* 인사말 — 처음 가입한 분에게도 「다시 오신」이 나와 바꿈(2026-12-14 수정계획 4-11, 대표님 문구) */}
        <h1 className="text-2xl font-bold font-serif text-ink">{name}님, 안녕하세요</h1>
        <p className="text-ink-soft text-sm mt-1">계정 현황을 확인하세요.</p>
      </div>

      {/* 내 프로그램 — 키·내려받기·입금 대기를 한 상자에(예전 숫자 카드 3장 + 상태 안내 띠 3종 대신) */}
      <MyPrograms userId={user.id} />

      {/* 시작하기 체크리스트 — 쓸 수 있는 라이선스가 있을 때만 */}
      <OnboardingChecklist
        hasLicense={activeLicenses > 0}
        hasDownloaded={(downloadedCount ?? 0) > 0}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 활성 구독 */}
        <Section title="활성 구독" href="/dashboard/billing">
          {subscriptions && subscriptions.length > 0 ? (
            <div className="flex flex-col gap-3">
              {subscriptions.map((sub: any) => {
                const cancelling = deriveSubStatus(sub) === 'cancelling'
                return (
                <div key={sub.id} className="flex items-start justify-between gap-3 py-3 border-b border-rule last:border-0">
                  <div className="min-w-0">
                    <p className="text-sm text-ink font-medium truncate">
                      {priceNameMap.get(sub.product_price_id) ?? productNameByOrderId.get(sub.order_id) ?? 'CoreZent 제품'}
                    </p>
                    <p className="text-xs text-ink-faint mt-0.5">
                      {sub.billing_interval === 'annual' ? '연간' : '월간'} 플랜
                    </p>
                    <p className="text-xs text-ink-faint mt-0.5">
                      시작일 {fmtDate(sub.current_period_start)}
                    </p>
                  </div>
                  {cancelling ? (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-caution-soft text-caution border border-caution/20 shrink-0">
                      취소 예약
                    </span>
                  ) : (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-ok-soft text-ok border border-ok/20 shrink-0">
                      활성
                    </span>
                  )}
                </div>
                )
              })}
            </div>
          ) : (
            // "제품 둘러보기" 링크는 위 상태 배너에만 둔다(같은 유도가 3중으로 겹치던 것 정리)
            <EmptyState fill message="활성 구독이 없습니다." />
          )}
        </Section>

        {/* 최근 주문 */}
        <Section title="최근 주문" href="/dashboard/billing">
          {orders && orders.length > 0 ? (
            <div className="flex flex-col gap-3">
              {orders.map((order: any) => (
                <div key={order.id} className="flex items-center justify-between py-3 border-b border-rule last:border-0">
                  <div>
                    <p className="text-sm text-ink font-medium">{priceNameMap.get(order.product_price_id) ?? productNameByOrderId.get(order.id) ?? '주문'}</p>
                    <p className="text-xs text-ink-faint mt-0.5">
                      {fmtDate(order.created_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-ink">{formatMoney(order.amount, order.currency)}</p>
                    <StatusBadge status={order.status} amount={Number(order.amount) || 0} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState fill message="아직 주문이 없습니다." />
          )}
        </Section>
      </div>
    </PageContainer>
  )
}

// ─── 서브 컴포넌트 ───────────────────────────────────────────

function Section({ title, href, children }: {
  title: string
  href: string
  children: React.ReactNode
}) {
  // flex-col: 빈 상태(EmptyState fill)가 옆 카드와 묶인 높이를 채우며 세로 가운데에 오도록.
  // 내용이 있을 때는 세로 쌓임 그대로라 영향이 없다.
  return (
    <div className="bg-paper-raised border border-rule rounded-card p-5 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <Link href={href} className="text-xs text-mark hover:underline">전체 보기</Link>
      </div>
      {children}
    </div>
  )
}

function StatusBadge({ status, amount }: { status: string; amount: number }) {
  // ₩0(무료·테스트) 주문은 "결제 완료"와 구분되는 '무료' 배지로 표시
  if (status === 'paid' && amount <= 0) {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full border text-info bg-info-soft border-info/20">
        무료
      </span>
    )
  }
  const map: Record<string, string> = {
    paid:            'text-ok bg-ok-soft border-ok/20',
    pending:         'text-caution bg-caution-soft border-caution/20',
    pending_deposit: 'text-caution bg-caution-soft border-caution/20',
    failed:          'text-danger bg-danger-soft border-danger/20',
    refunded:        'text-info bg-info-soft border-info/20',
  }
  const labelMap: Record<string, string> = {
    paid: '결제 완료', pending: '대기 중', pending_deposit: '입금 대기', failed: '실패', refunded: '환불됨',
  }
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full border ${map[status] ?? map.pending}`}>
      {labelMap[status] ?? status}
    </span>
  )
}
