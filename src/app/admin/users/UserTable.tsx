'use client'

/**
 * @컴포넌트: UserTable
 * @설명: 관리자 사용자 목록 — 서버사이드 검색·정렬·페이지 나누기(조건은 주소에 담김),
 *        Status 배지, 구매 내역 아코디언, CSV 내보내기. 목록은 보기만 —
 *        역할 변경·탈퇴는 회원 상세(users/[id]/AccountActions)로 옮겼다(2026-12-14 수정계획 5-8). 관리자는 이름 옆 배지.
 *        데이터는 현재 페이지 분량만 받는다(전 회원을 통째로 받지 않는다 — page.tsx 참조).
 */

import { useState, Fragment } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Receipt, Search, X, MessageSquare, ExternalLink } from 'lucide-react'
import { formatMoney } from '@/lib/money'
import type { UserSort, UserTab } from './query'
import CsvExportButton from './CsvExportButton'
import Pagination from '@/components/common/Pagination'
import SelectField from '@/components/common/SelectField'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import InitialAvatar from '@/components/common/InitialAvatar'

interface Order {
  id: string
  user_id: string
  amount: number
  currency: string
  status: string
  created_at: string
  cancelReason: string | null
}

interface UserData {
  id: string
  name: string
  email: string
  role: string
  created_at: string
  status: string
  hasPayout: boolean
  orders: Order[]
}

interface Props {
  users: UserData[]
  /** 현재 검색 조건의 전체 인원(페이지와 무관) */
  total: number
  page: number
  pageSize: number
  q: string
  sort: UserSort
  /** 지금 보는 칸 — 활성 회원 / 탈퇴 회원 */
  tab: UserTab
  /** 두 칸의 인원(지금 검색 조건 기준) */
  tabCounts: Record<UserTab, number>
}

/** 목록 칸 — 활성 회원과 탈퇴 회원을 나눠 본다(2026-12-23 대표님 요청) */
const TABS: { value: UserTab; label: string }[] = [
  { value: 'active',    label: '회원' },
  { value: 'withdrawn', label: '탈퇴 회원' },
]

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })
}

function fmtCurrency(amount: number, currency: string) {
  // DB의 amount는 그 통화의 최소단위 정수 — 환산·기호는 lib/money 한 곳에서만 한다
  return formatMoney(amount, currency)
}

const orderStatusStyle: Record<string, string> = {
  paid:      'text-ok',
  pending:   'text-caution',
  refunded:  'text-info',
  cancelled: 'text-danger',
}

const orderStatusLabel: Record<string, string> = {
  paid:      '결제됨',
  pending:   '대기 중',
  refunded:  '환불됨',
  cancelled: '취소됨',
}

/** 아이콘 버튼 + 툴팁 */
function IconBtn({
  onClick,
  active,
  disabled,
  tooltip,
  danger,
  children,
}: {
  onClick: () => void
  active?: boolean
  disabled?: boolean
  tooltip: string
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={tooltip}
        className={`p-2 rounded-lg transition-colors ${
          disabled
            ? 'text-ink-faint cursor-not-allowed'
            : active
            ? 'bg-mark/10 text-mark'
            : danger
            ? 'text-ink-faint hover:text-danger hover:bg-danger-soft'
            : 'text-ink-faint hover:text-ink hover:bg-paper-shade'
        }`}
      >
        {children}
      </button>
      {/* 툴팁 */}
      <span className="absolute bottom-full right-0 mb-1.5 px-2 py-1 text-[11px] text-white bg-ink border border-rule rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-30">
        {tooltip}
      </span>
    </div>
  )
}

export default function UserTable({ users, total, page, pageSize, q, sort, tab, tabCounts }: Props) {
  const router = useRouter()
  const [expandedId, setExpandedId]       = useState<string | null>(null)

  /**
   * @함수명: buildHref
   * @설명: 검색어·정렬·칸을 유지한 채 페이지만 바꾸는 주소를 만듭니다(페이지네이션·정렬·칸·검색어 지우기 공용).
   * @매개변수: p - 이동할 페이지 / over - 바꿀 값(정렬·칸·검색어)
   * @반환값: /admin/users?... 주소 문자열
   */
  function buildHref(p: number, over: { sort?: UserSort; tab?: UserTab; q?: string } = {}): string {
    const params = new URLSearchParams()
    const qq = over.q ?? q
    if (qq) params.set('q', qq)
    const s = over.sort ?? sort
    if (s !== 'joined') params.set('sort', s)
    const t = over.tab ?? tab
    if (t !== 'active') params.set('tab', t)
    if (p > 1) params.set('page', String(p))
    const qs = params.toString()
    return qs ? `/admin/users?${qs}` : '/admin/users'
  }

  function toggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id))
  }

  return (
    <PageContainer variant="admin" className="space-y-6">

      {/* ── 헤더 + 검색·정렬·내보내기 ─────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif text-ink">회원</h1>
          <p className="text-sm text-ink-soft mt-1">
            {q ? `검색 결과 ${total}명` : `총 ${total}명`}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {/* 검색바 — 엔터로 검색(서버 조회 — 전체 회원 대상, 조건은 주소에 담김) */}
          <form action="/admin/users" method="GET" className="relative sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint pointer-events-none" />
            <input
              type="text"
              name="q"
              defaultValue={q}
              placeholder="이메일 또는 이름으로 검색..."
              aria-label="검색"
              className="w-full bg-paper border border-rule rounded-xl pl-9 pr-8 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark transition-colors"
            />
            {sort !== 'joined' && <input type="hidden" name="sort" value={sort} />}
            {tab !== 'active' && <input type="hidden" name="tab" value={tab} />}
            {q && (
              <Link
                href={buildHref(1, { q: '' })}
                title="검색어 지우기"
                aria-label="검색어 지우기"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink transition-colors"
              >
                <X size={12} />
              </Link>
            )}
          </form>

          {/* 정렬 — 가입일·이름 두 가지만 */}
          <SelectField
            size="md"
            aria-label="정렬 기준"
            value={sort}
            onChange={(e) => router.push(buildHref(1, { sort: e.target.value === 'name' ? 'name' : 'joined' }))}
          >
            <option value="joined">가입일 최신순</option>
            <option value="name">이름순</option>
          </SelectField>

          {/* CSV 내보내기 — 지금 화면의 검색 조건·칸 그대로(확인 창·반출 기록) */}
          <CsvExportButton q={q} sort={sort} tab={tab} total={total} />
        </div>
      </div>

      {/* ── 칸 — 활성 회원 / 탈퇴 회원(회원 문의 화면과 같은 모양). 숫자는 지금 검색 조건 기준 ── */}
      <div className="overflow-x-auto -mx-1 px-1">
        <div className="flex gap-1 border border-rule bg-paper-raised rounded-xl p-1 w-max min-w-full sm:w-fit sm:min-w-0">
          {TABS.map((t) => (
            <Link
              key={t.value}
              href={buildHref(1, { tab: t.value })}
              aria-current={tab === t.value ? 'page' : undefined}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                tab === t.value ? 'bg-mark/10 text-mark' : 'text-ink-soft hover:text-ink'
              }`}
            >
              {t.label} {tabCounts[t.value].toLocaleString('ko-KR')}명
            </Link>
          ))}
        </div>
      </div>

      {/* ── 테이블 ────────────────────────────────────────────── */}
      <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
        {users.length === 0 ? (
          <EmptyState message={q ? '검색 결과가 없습니다.' : tab === 'withdrawn' ? '탈퇴 회원이 없습니다.' : '사용자가 없습니다.'} />
        ) : (
          <div className="overflow-x-auto">
            {/* table-cards — 휴대폰 폭에서는 줄마다 카드(globals.css, 수정계획 5-12) */}
            <table className="w-full text-sm table-cards">
              <thead>
                <tr className="border-b border-rule">
                  <th className="text-left px-5 py-3 text-xs text-ink-faint font-medium">사용자</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">이메일 / 상태</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium hidden lg:table-cell">가입일</th>
                  <th className="text-right px-4 py-3 text-xs text-ink-faint font-medium">작업</th>
                </tr>
              </thead>

              <tbody>
                {users.map((u) => (
                  <Fragment key={u.id}>
                    {/* ── 메인 행 ── */}
                    <tr className="border-b border-rule/50 hover:bg-paper-shade transition-colors">

                      {/* 아바타 + 이름 */}
                      <td className="px-5 py-3 card-title">
                        <div className="flex items-center gap-3">
                          {/* 이름 기반 자동 색(공용 InitialAvatar). 탈퇴 회원은 상태 정보라 위험색 유지 */}
                          <InitialAvatar name={u.name} fallbackText={u.email} inactive={u.status === 'inactive'} />
                          <span className="text-ink font-medium truncate max-w-[100px]">
                            {u.name || '—'}
                          </span>
                          {u.role === 'admin' && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border border-pen/30 text-pen bg-pen/10">관리자</span>
                          )}
                        </div>
                      </td>

                      {/* 이메일 + Status 배지 */}
                      <td className="px-4 py-3" data-label="메일 · 상태">
                        <div className="flex flex-col gap-1.5">
                          <span className="text-ink-soft text-xs truncate max-w-[160px]">{u.email}</span>
                          <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full w-fit border ${
                            u.status === 'inactive'
                              ? 'bg-danger-soft text-danger border-danger/20'
                              : 'bg-ok-soft text-ok border-ok/20'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${u.status === 'inactive' ? 'bg-danger' : 'bg-ok'}`} />
                            {u.status === 'inactive' ? '비활성' : '활성'}
                          </span>
                          {u.hasPayout && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full w-fit border bg-mark/10 text-mark border-mark/30">
                              정산계좌 ✓
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 가입일 */}
                      <td className="px-4 py-3 text-ink-faint whitespace-nowrap hidden lg:table-cell" data-label="가입일">
                        {fmtDate(u.created_at)}
                      </td>

                      {/* 액션 버튼 */}
                      <td className="px-4 py-3" data-label="작업">
                        <div className="flex items-center justify-end gap-1">
                          {/* 사용자 상세 */}
                          <Link
                            href={`/admin/users/${u.id}`}
                            title="사용자 상세"
                            aria-label={`${u.email} 사용자 상세 보기`}
                            className="p-2 rounded-lg text-ink-faint hover:text-ink hover:bg-paper-shade transition-colors"
                          >
                            <ExternalLink size={14} />
                          </Link>

                          {/* 구매 내역 */}
                          <IconBtn
                            onClick={() => toggleExpand(u.id)}
                            active={expandedId === u.id}
                            tooltip="구매 내역"
                          >
                            <Receipt size={14} />
                          </IconBtn>
                        </div>
                      </td>
                    </tr>

                    {/* ── 아코디언 — 구매 내역 ── */}
                    {expandedId === u.id && (
                      <tr className="border-b border-rule/50">
                        <td colSpan={4} className="px-5 py-4 bg-paper-shade">
                          <p className="text-xs font-semibold text-ink-faint uppercase tracking-widest mb-3">
                            구매 내역 — {u.name || u.email}
                          </p>
                          {u.orders.length === 0 ? (
                            <p className="text-sm text-ink-faint py-4 text-center">구매 내역이 없습니다.</p>
                          ) : (
                            <div className="max-h-[340px] overflow-y-auto rounded-lg border border-rule">
                              <table className="w-full text-xs">
                                <thead className="sticky top-0 z-10 bg-paper">
                                  <tr className="border-b border-rule">
                                    <th className="text-left px-4 py-2 text-ink-faint font-medium">주문 ID</th>
                                    <th className="text-left px-4 py-2 text-ink-faint font-medium">금액</th>
                                    <th className="text-left px-4 py-2 text-ink-faint font-medium">상태</th>
                                    <th className="text-left px-4 py-2 text-ink-faint font-medium">날짜</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {u.orders.map((o) => (
                                    <Fragment key={o.id}>
                                      <tr className="border-b border-rule/20 last:border-0 hover:bg-paper-shade">
                                        <td className="px-4 py-2.5 font-mono text-ink-faint">
                                          #{o.id.slice(0, 8).toUpperCase()}
                                        </td>
                                        <td className="px-4 py-2.5 text-ink font-medium">
                                          {fmtCurrency(o.amount, o.currency)}
                                        </td>
                                        <td className="px-4 py-2.5">
                                          <span className={`font-semibold ${orderStatusStyle[o.status] ?? 'text-ink-soft'}`}>
                                            {orderStatusLabel[o.status] ?? o.status}
                                          </span>
                                        </td>
                                        <td className="px-4 py-2.5 text-ink-faint whitespace-nowrap">
                                          {fmtDate(o.created_at)}
                                        </td>
                                      </tr>
                                      {/* 취소 사유 표시 (cancelled 구독에 연결된 주문) */}
                                      {o.cancelReason && (
                                        <tr className="border-b border-rule/20 last:border-0">
                                          <td colSpan={4} className="px-4 pb-2.5 pt-0">
                                            <div className="flex items-start gap-1.5 pl-1">
                                              <MessageSquare size={11} className="text-ink-faint mt-0.5 shrink-0" />
                                              <span className="text-xs text-ink-soft leading-relaxed">{o.cancelReason}</span>
                                            </div>
                                          </td>
                                        </tr>
                                      )}
                                    </Fragment>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── 페이지네이션 — 공용 부품(검색어·정렬 유지) ─────────── */}
      <Pagination page={page} total={total} pageSize={pageSize} buildHref={(p) => buildHref(p)} />

    </PageContainer>
  )
}
