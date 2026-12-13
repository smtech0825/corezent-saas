/**
 * @파일: admin/page.tsx
 * @설명: 관리자 대시보드 개요 — 핵심 통계 카드 + 최근 주문/가입 테이블
 *        이번 달·올해 신규 가입자·매출(한국 시간 기준) + 지난달/작년 같은 기간과 숫자로 비교
 *        (2026-12-13: % 대신 숫자 — 숫자가 작을 때 %는 뜻 없이 흔들렸다. 경계는 _lib/overview-periods.ts)
 *        지니워크 키 카드는 외부 DB라 Suspense로 따로 그린다(_components/GwKeyStatCard.tsx)
 *        열린 티켓 아이콘 → /admin/support 링크
 */

import { Suspense } from 'react'

import { createAdminClient } from '@/lib/supabase/admin'
import { formatMoney, sumAndFormat } from '@/lib/money'
import {
  Users, DollarSign, MessageSquare,
  TrendingUp, UserPlus,
} from 'lucide-react'
import ChurnAnalysis, { type CancelEntry } from './ChurnAnalysis'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import StatCard from '@/components/common/StatCard'
import InitialAvatar from '@/components/common/InitialAvatar'
import { requireAdminPage } from '@/lib/require-admin'
import { kstOverviewPeriods } from './_lib/overview-periods'
import GwKeyStatCard, { GwKeyStatCardFallback } from './_components/GwKeyStatCard'

export const dynamic = 'force-dynamic'

export const metadata = { title: '관리자 개요' }

function fmt(n: number) {
  return new Intl.NumberFormat('en-US').format(n)
}
/** 주문 행 중 금액 집계에 필요한 최소 모양 — amount는 통화의 최소단위 정수 */
type AmountRow = { amount: number | null; currency: string | null }
function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })
}

/**
 * @함수명: revenueLabel
 * @설명: 기간 매출을 통화별로 합산해 표시 문자열로 만듭니다. 주문이 없으면 「없음」.
 * @매개변수: rows - amount(최소단위)·currency를 가진 주문 행
 * @반환값: 표시 문자열
 */
function revenueLabel(rows: AmountRow[]): string {
  return rows.length > 0 ? sumAndFormat(rows) : '없음'
}

const statusColors: Record<string, string> = {
  paid:      'text-ok bg-ok-soft',
  pending:   'text-caution bg-caution-soft',
  refunded:  'text-info bg-info-soft',
  cancelled: 'text-danger bg-danger-soft',
  active:    'text-ok bg-ok-soft',
  open:      'text-caution bg-caution-soft',
  answered:  'text-info bg-info-soft',
  closed:    'text-ink-soft bg-paper-shade',
  admin:     'text-mark bg-mark/10',
  user:      'text-ink-soft bg-paper-shade',
}

/** 주문 상태 표시 라벨 — UserTable.tsx의 한글 라벨과 통일 (paid=결제됨/pending=대기 중/refunded=환불됨/cancelled=취소됨) */
const orderStatusLabel: Record<string, string> = {
  paid:      '결제됨',
  pending:   '대기 중',
  refunded:  '환불됨',
  cancelled: '취소됨',
}

export default async function AdminPage() {
  await requireAdminPage()
  const adminClient = createAdminClient()

  // ── 한국 시간 기준 기간 경계 + 지난달/작년 '같은 기간' 끝 ─────────────
  const p = kstOverviewPeriods()

  // ── 최근 가입자 · 주문자 이메일 · 구독 취소 사유 ─────────────────
  // 아래 큰 묶음과 함께 돌린다(뒤에서 차례로 기다리면 DB 왕복이 세 번 더 든다).
  // 쿼리는 then이 불려야 출발하므로 Promise.all로 감싸 여기서 바로 출발시킨다. 셋 다 실패해도 거부되지 않는다.
  const extrasPromise = Promise.all([
    adminClient
      .from('profiles')
      .select('id, name, role, created_at')
      .order('created_at', { ascending: false })
      .limit(5),
    // 이메일 조회 실패 시 빈 표로 넘어간다
    adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
      .then(({ data }) => new Map<string, string>(data.users.map((u) => [u.id, u.email ?? ''])))
      .catch(() => new Map<string, string>()),
    // Churn Analysis
    adminClient
      .from('subscriptions')
      .select('cancellation_reason, updated_at, user_id')
      .not('cancellation_reason', 'is', null)
      .order('updated_at', { ascending: false }),
  ])

  // ── 병렬 쿼리 ────────────────────────────────────────────────
  const [
    userCountRes,
    revenueAllRes,
    licenseCountRes,
    ticketCountRes,
    recentOrdersRes,
    // 가입: 이번 달 / 지난달 같은 기간 / 올해 / 작년 같은 기간
    usersMonthRes,
    usersPrevMonthRes,
    usersYearRes,
    usersPrevYearRes,
    // 매출(paid): 이번 달 / 지난달 같은 기간 / 올해 / 작년 같은 기간
    revMonthRes,
    revPrevMonthRes,
    revYearRes,
    revPrevYearRes,
  ] = await Promise.all([
    adminClient.from('profiles').select('*', { count: 'exact', head: true }),
    adminClient.from('orders').select('amount, currency').eq('status', 'paid'),
    adminClient.from('licenses').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    adminClient.from('support_tickets').select('*', { count: 'exact', head: true }).eq('status', 'open'),
    adminClient
      .from('orders')
      .select('id, amount, currency, status, created_at, user_id')
      .order('created_at', { ascending: false })
      .limit(8),

    // 가입 — 이번 달·올해는 지금까지, 비교는 지난달·작년의 같은 경과 시간까지
    adminClient.from('profiles').select('*', { count: 'exact', head: true })
      .gte('created_at', p.monthStart),
    adminClient.from('profiles').select('*', { count: 'exact', head: true })
      .gte('created_at', p.prevMonthStart).lt('created_at', p.prevMonthCut),
    adminClient.from('profiles').select('*', { count: 'exact', head: true })
      .gte('created_at', p.yearStart),
    adminClient.from('profiles').select('*', { count: 'exact', head: true })
      .gte('created_at', p.prevYearStart).lt('created_at', p.prevYearCut),

    // 매출 (paid만) — 기간은 위와 같다
    adminClient.from('orders').select('amount, currency').eq('status', 'paid')
      .gte('created_at', p.monthStart),
    adminClient.from('orders').select('amount, currency').eq('status', 'paid')
      .gte('created_at', p.prevMonthStart).lt('created_at', p.prevMonthCut),
    adminClient.from('orders').select('amount, currency').eq('status', 'paid')
      .gte('created_at', p.yearStart),
    adminClient.from('orders').select('amount, currency').eq('status', 'paid')
      .gte('created_at', p.prevYearStart).lt('created_at', p.prevYearCut),
  ])

  // ── 집계 ─────────────────────────────────────────────────────
  const totalUsers     = userCountRes.count ?? 0
  const activeLicenses = licenseCountRes.count ?? 0
  const openTickets    = ticketCountRes.count ?? 0
  const recentOrders   = recentOrdersRes.data ?? []

  const newUsersMonth  = usersMonthRes.count ?? 0
  const prevUsersMonth = usersPrevMonthRes.count ?? 0
  const newUsersYear   = usersYearRes.count ?? 0
  const prevUsersYear  = usersPrevYearRes.count ?? 0

  // 화면에 찍을 금액은 통화별로 합산해 표기한다(합계 숫자를 다시 나누거나 기호를 붙이지 않는다).
  const totalRevenueLabel = sumAndFormat(revenueAllRes.data ?? [])
  const revMonthLabel     = revenueLabel(revMonthRes.data ?? [])
  const prevRevMonthLabel = revenueLabel(revPrevMonthRes.data ?? [])
  const revYearLabel      = revenueLabel(revYearRes.data ?? [])
  const prevRevYearLabel  = revenueLabel(revPrevYearRes.data ?? [])

  const [{ data: recentUsers }, emailMap, { data: cancelledSubs }] = await extrasPromise

  const cancelEntries: CancelEntry[] = (cancelledSubs ?? []).map((s) => ({
    reason:    s.cancellation_reason as string,
    email:     emailMap.get(s.user_id as string) ?? '—',
    updatedAt: s.updated_at as string,
  }))

  return (
    <PageContainer variant="admin" className="space-y-6">
      {/* 헤더 */}
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">개요</h1>
        <p className="text-sm text-ink-soft mt-1">다시 오신 것을 환영합니다. 현재 상황을 확인하세요.</p>
      </div>

      {/* 통계 카드 4개 — 공용 StatCard. items-start: 보조 수치가 없는 카드는
          옆 카드 높이에 맞춰 늘어나지 않고 내용만큼 작아진다(빈 공간 금지). */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 items-start">
        <StatCard
          icon={<Users size={17} className="text-mark" />}
          value={fmt(totalUsers)}
          label="총 사용자"
          subMetrics={[
            { label: '이번 달 신규', value: fmt(newUsersMonth), compare: `지난달 같은 기간 ${fmt(prevUsersMonth)}명` },
            { label: '올해 신규', value: fmt(newUsersYear), compare: `작년 같은 기간 ${fmt(prevUsersYear)}명` },
          ]}
        />
        <StatCard
          icon={<DollarSign size={17} className="text-mark" />}
          value={totalRevenueLabel}
          label="총 매출"
          subMetrics={[
            { label: '이번 달 매출', value: revMonthLabel, compare: `지난달 같은 기간 ${prevRevMonthLabel}` },
            { label: '올해 매출', value: revYearLabel, compare: `작년 같은 기간 ${prevRevYearLabel}` },
          ]}
        />
        {/* 지니워크 키 — 외부 DB라 따로 그린다(느려도 다른 카드가 먼저 뜬다). 사이트 구매 기록 수는 아래 줄에 */}
        <Suspense fallback={<GwKeyStatCardFallback siteLicenses={activeLicenses} />}>
          <GwKeyStatCard siteLicenses={activeLicenses} />
        </Suspense>
        <StatCard
          icon={<MessageSquare size={17} className="text-mark" />}
          value={fmt(openTickets)}
          label="열린 티켓"
          iconHref="/admin/support"
          iconTitle="고객지원 티켓 보기"
        />
      </div>

      {/* 두 컬럼 테이블 */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* 최근 주문 (3/5) */}
        <div className="xl:col-span-3 border border-rule bg-paper-raised rounded-card overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-2">
              <TrendingUp size={16} className="text-ink-soft" />
              <h2 className="text-sm font-semibold text-ink">최근 주문</h2>
            </div>
            <a href="/admin/orders" className="text-xs text-mark hover:underline">전체 보기</a>
          </div>
          {recentOrders.length === 0 ? (
            <EmptyState message="아직 주문이 없습니다." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="text-left px-6 py-3 text-xs text-ink-faint font-medium">사용자</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">금액</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">상태</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">날짜</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => (
                    <tr key={order.id} className="border-b border-rule/50 hover:bg-paper-shade transition-colors">
                      <td className="px-6 py-3 text-ink-soft truncate max-w-[160px]">
                        {emailMap.get(order.user_id) || '—'}
                      </td>
                      <td className="px-4 py-3 text-ink font-medium">
                        {formatMoney(order.amount, order.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColors[order.status] ?? 'text-ink-soft bg-paper-shade'}`}>
                          {orderStatusLabel[order.status] ?? order.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink-faint whitespace-nowrap">
                        {fmtDate(order.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 최근 가입자 (2/5) */}
        <div className="xl:col-span-2 border border-rule bg-paper-raised rounded-card overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-2">
              <UserPlus size={16} className="text-ink-soft" />
              <h2 className="text-sm font-semibold text-ink">최근 가입자</h2>
            </div>
            <a href="/admin/users" className="text-xs text-mark hover:underline">전체 보기</a>
          </div>
          {(!recentUsers || recentUsers.length === 0) ? (
            <EmptyState message="아직 사용자가 없습니다." />
          ) : (
            <div className="divide-y divide-rule/50">
              {recentUsers.map((u) => (
                <div key={u.id} className="flex items-center gap-3 px-6 py-3 hover:bg-paper-shade transition-colors">
                  <InitialAvatar name={u.name} fallbackText={emailMap.get(u.id)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink font-medium truncate">{u.name || '알 수 없음'}</p>
                    <p className="text-xs text-ink-faint">{fmtDate(u.created_at)}</p>
                  </div>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded capitalize ${statusColors[u.role] ?? 'text-ink-soft bg-paper-shade'}`}>
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Churn Analysis */}
      <ChurnAnalysis entries={cancelEntries} />
    </PageContainer>
  )
}

// 카드 하단 보조 수치 행과 – 표시는 공용 StatCard(components/common/StatCard.tsx)가 그린다.
