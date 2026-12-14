/**
 * @파일: admin/support/page.tsx
 * @설명: 관리자 지원 티켓 목록 — 상태별 필터, 서버사이드 페이지네이션 (10개/페이지)
 *        검색(?q= 제목·회원 메일)과 「손님 답장 대기」 배지(수정계획 5-6): 열림·답변됨 중 관리자 답변이 있고
 *        마지막 글이 손님 것인 문의 — 개요 「회원 문의 답변 대기」와 같은 기준(TodoCards). DB 변경 없음.
 *        일괄 닫기(수정계획 5-14): 열림·답변됨 줄에만 체크칸. 그런 줄이 없으면 체크 칸(열) 자체가 없다.
 */

import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import Pagination from '@/components/common/Pagination'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import { parsePageParam } from '@/lib/validate'
import { supportCategoryLabel, supportPriorityLabel, supportStatusLabel } from '@/lib/support-categories'
import { requireAdminPage } from '@/lib/require-admin'
import { makeListHref, firstParam } from '../_components/ListFilterParts'
import { toLike } from '../gw-keys/_lib/keyQuery'
import BulkScope from '../_components/BulkScope'
import { closeTickets, reopenTickets } from './actions'

export const dynamic = 'force-dynamic'

export const metadata = { title: '회원 문의' }

const PAGE_SIZE = 10

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })
}

const statusColors: Record<string, string> = {
  open:     'text-caution bg-caution-soft',
  answered: 'text-info bg-info-soft',
  closed:   'text-ink-soft bg-paper-shade',
}

const priorityColors: Record<string, string> = {
  low:    'text-ink-faint',
  normal: 'text-ink-soft',
  high:   'text-caution',
  urgent: 'text-danger',
}

export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; page?: string | string[]; q?: string | string[] }>
}) {
  await requireAdminPage()
  const sp = await searchParams
  const status = firstParam(sp.status) || undefined
  const page = parsePageParam(firstParam(sp.page))
  const offset = (page - 1) * PAGE_SIZE
  const q = firstParam(sp.q).trim().slice(0, 80)
  const like = toLike(q)

  const adminClient = createAdminClient()

  // 회원 메일 — 목록 표시와 메일 검색에 함께 쓴다
  let emailMap: Map<string, string> = new Map()
  try {
    const { data: { users: authUsers } } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
    emailMap = new Map(authUsers.map((u) => [u.id, u.email ?? '']))
  } catch { /* 무시 — 메일 칸만 비고 제목 검색은 그대로 */ }
  // 검색: 제목 또는 메일이 맞는 회원의 문의
  const qLower = q.toLowerCase()
  const mailIds = q ? [...emailMap].filter(([, e]) => e.toLowerCase().includes(qLower)).map(([id]) => id).slice(0, 200) : []
  const searchOr = like
    ? [`subject.ilike.%${like}%`, ...(mailIds.length ? [`user_id.in.(${mailIds.join(',')})`] : [])].join(',')
    : ''

  /** 목록 행 공통 형태 — category는 062 적용 전이면 빠질 수 있어 선택 필드 */
  type TicketRow = {
    id: string; user_id: string; subject: string; status: string; priority: string
    category?: string | null; is_read: boolean; created_at: string; updated_at: string
  }

  /**
   * @함수명: fetchTickets
   * @설명: 티켓 목록을 조회합니다. category 칸 포함으로 먼저 시도하고, 칸이 아직
   *        없으면(062 미적용) 빼고 재시도합니다 — 화면이 통째로 비지 않게.
   *        select 문자열은 타입 파싱 때문에 리터럴이어야 해서 두 체인으로 나뉜다.
   * @매개변수: withCategory - category 칸을 select에 포함할지
   * @반환값: supabase 조회 결과 그대로
   */
  async function fetchTickets(withCategory: boolean) {
    if (withCategory) {
      let query = adminClient
        .from('support_tickets')
        .select('id, user_id, subject, status, priority, category, is_read, created_at, updated_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1)
      if (status && status !== 'all') query = query.eq('status', status)
      if (searchOr) query = query.or(searchOr)
      return query
    }
    let query = adminClient
      .from('support_tickets')
      .select('id, user_id, subject, status, priority, is_read, created_at, updated_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1)
    if (status && status !== 'all') query = query.eq('status', status)
    if (searchOr) query = query.or(searchOr)
    return query
  }

  let res = await fetchTickets(true)
  if (res.error) res = await fetchTickets(false)
  const tickets = (res.data ?? []) as TicketRow[]
  const total = res.count

  // 손님 답장 대기 — 이 쪽의 열림·답변됨 문의만 글 기록을 읽어 판단한다(읽기 실패면 배지만 안 붙는다)
  const waiting = new Set<string>()
  const liveIds = tickets.filter((t) => t.status === 'open' || t.status === 'answered').map((t) => t.id)
  if (liveIds.length > 0) {
    const { data: replies } = await adminClient
      .from('support_replies').select('ticket_id, is_admin, created_at')
      .in('ticket_id', liveIds).order('created_at', { ascending: false })
    const last = new Map<string, boolean>()
    const answeredOnce = new Set<string>()
    for (const r of replies ?? []) {
      const id = r.ticket_id as string
      if (!last.has(id)) last.set(id, Boolean(r.is_admin))
      if (r.is_admin) answeredOnce.add(id)
    }
    for (const [id, isAdmin] of last) if (!isAdmin && answeredOnce.has(id)) waiting.add(id)
  }

  const list = tickets.map((t) => ({
    ...t,
    category: t.category ?? null,
    email: emailMap.get(t.user_id) ?? '—',
    shortId: t.id.slice(0, 8).toUpperCase(),
  }))

  const tabs = [
    { label: '전체',    value: 'all' },
    { label: '열림',    value: 'open' },
    { label: '답변됨',  value: 'answered' },
    { label: '닫힘',    value: 'closed' },
  ]

  const activeTab = status ?? 'all'
  const isLive = (s: string) => s === 'open' || s === 'answered'
  const anyLive = list.some((t) => isLive(t.status))

  function buildHref(p: number) {
    return makeListHref('/admin/support', { status: activeTab, q }, { page: String(p) })
  }

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">회원 문의</h1>
        <p className="text-sm text-ink-soft mt-1">
          티켓 {total ?? 0}개
        </p>
      </div>

      {/* 상태 탭 필터 + 검색 */}
      <div className="flex flex-wrap items-center gap-3">
      <div className="overflow-x-auto -mx-1 px-1">
      <div className="flex gap-1 border border-rule bg-paper-raised rounded-xl p-1 w-max min-w-full sm:w-fit sm:min-w-0">
        {tabs.map((tab) => (
          <Link
            key={tab.value}
            href={makeListHref('/admin/support', { status: tab.value, q }, { page: '1' })}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              activeTab === tab.value
                ? 'bg-mark/10 text-mark'
                : 'text-ink-soft hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
      </div>
      <form action="/admin/support" className="flex items-center gap-1.5">
        <input type="hidden" name="status" value={activeTab} />
        <input type="search" name="q" defaultValue={q} placeholder="제목·회원 메일 검색" aria-label="회원 문의 검색"
          className="w-52 bg-paper border border-rule rounded-full px-3 py-1 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark" />
        <button type="submit"
          className="px-2.5 py-1 rounded-full text-xs border border-rule text-ink-soft hover:text-ink hover:border-mark/40 transition-colors cursor-pointer">
          찾기
        </button>
      </form>
      </div>

      <BulkScope buttonLabel="선택한 문의 닫기" doneText="닫았습니다"
        note="닫힌 문의는 체크할 수 없어요 · 닫아도 손님에게 메일은 가지 않아요" run={closeTickets} undo={reopenTickets}>
      <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
        {list.length === 0 ? (
          <EmptyState message={q ? '조건에 맞는 문의가 없습니다.' : '티켓이 없습니다.'} />
        ) : (
          <div className="overflow-x-auto">
            {/* table-cards — 휴대폰 폭에서는 줄마다 카드(globals.css, 수정계획 5-12) */}
            <table className="w-full text-sm table-cards">
              <thead>
                <tr className="border-b border-rule">
                  {anyLive && (
                    <th className="pl-6 pr-1 py-3 w-8">
                      <input type="checkbox" data-bulk-all="" aria-label="이 쪽의 열린 문의 모두 선택" className="size-4 align-middle accent-mark cursor-pointer" />
                    </th>
                  )}
                  <th className={`text-left ${anyLive ? 'px-3' : 'px-6'} py-3 text-xs text-ink-faint font-medium`}>ID</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">제목</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">사용자</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">유형</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">우선순위</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">상태</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">날짜</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">작업</th>
                </tr>
              </thead>
              <tbody>
                {list.map((t) => (
                  <tr
                    key={t.id}
                    className={`border-b border-rule hover:bg-paper-shade has-[input:checked]:bg-mark/5 transition-colors ${!t.is_read ? 'bg-mark/5' : ''}`}
                  >
                    {anyLive && (isLive(t.status) ? (
                      <td className="pl-6 pr-1 py-3 w-8" data-label="선택">
                        <input type="checkbox" data-bulk-id={t.id} aria-label={`선택: ${t.subject}`} className="size-4 align-middle accent-mark cursor-pointer" />
                      </td>
                    ) : <td className="pl-6 pr-1 py-3 w-8" />)}
                    <td className={`${anyLive ? 'px-3' : 'px-6'} py-3`} data-label="번호">
                      <span className="font-mono text-xs text-ink-faint">#{t.shortId}</span>
                    </td>
                    <td className="px-4 py-3 card-title">
                      <span className={`font-medium ${!t.is_read ? 'text-ink' : 'text-ink-soft'}`}>
                        {!t.is_read && (
                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-danger mr-2 align-middle animate-pulse" />
                        )}
                        {t.subject}
                      </span>
                      {waiting.has(t.id) && (
                        <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full text-danger bg-danger-soft whitespace-nowrap">손님 답장 대기</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-soft truncate max-w-[160px]" data-label="사용자">{t.email}</td>
                    <td className="px-4 py-3 text-xs text-ink-soft whitespace-nowrap" data-label="유형">{supportCategoryLabel(t.category)}</td>
                    <td className="px-4 py-3" data-label="우선순위">
                      <span className={`text-xs font-medium capitalize ${priorityColors[t.priority] ?? 'text-ink-soft'}`}>
                        {supportPriorityLabel(t.priority)}
                      </span>
                    </td>
                    <td className="px-4 py-3" data-label="상태">
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full capitalize ${statusColors[t.status] ?? 'text-ink-soft bg-paper-shade'}`}>
                        {supportStatusLabel(t.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-faint whitespace-nowrap" data-label="날짜">{fmtDate(t.created_at)}</td>
                    <td className="px-4 py-3" data-label="작업">
                      <Link
                        href={`/admin/support/${t.id}`}
                        className="text-xs text-mark hover:text-ink transition-colors"
                      >
                        보기 →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </BulkScope>

      <Pagination
        page={page}
        total={total ?? 0}
        pageSize={PAGE_SIZE}
        buildHref={buildHref}
      />
    </PageContainer>
  )
}
