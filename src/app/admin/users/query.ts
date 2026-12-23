/**
 * @파일: admin/users/query.ts
 * @설명: 관리자 사용자 목록의 조회 단일 출처 — 목록 화면(page.tsx)과 CSV 내보내기
 *        (actions.ts)가 같은 검색·정렬 조건을 쓰도록 여기 한 곳에 둔다(사본 금지).
 *        서버 전용(createAdminClient) — 클라이언트에서 import 금지.
 *        검색: 이름(profiles.name ilike) + 이메일(auth 목록에서 부분 일치) 합집합.
 *        이메일은 auth.admin.listUsers 1페이지(1000명)까지만 — 그 이상은 알려진 한계.
 */

import { createAdminClient } from '@/lib/supabase/admin'

/** 정렬 종류 — joined: 가입일 최신순(기본) / name: 이름 가나다순 */
export type UserSort = 'joined' | 'name'

/** 목록 칸 — active: 활성 회원(기본) / withdrawn: 탈퇴 회원(profiles.status='inactive') — 2026-12-23 대표님 요청으로 나눔 */
export type UserTab = 'active' | 'withdrawn'

export interface UserOrderRow {
  id: string
  user_id: string
  amount: number
  currency: string
  status: string
  created_at: string
  cancelReason: string | null
}

export interface UserListRow {
  id: string
  name: string
  email: string
  role: string
  created_at: string
  status: string
  hasPayout: boolean
  orders: UserOrderRow[]
}

/**
 * @함수명: fetchUserList
 * @설명: 검색·정렬 조건에 맞는 회원 목록을 조회합니다. page를 주면 그 페이지만,
 *        주지 않으면 조건에 맞는 전체(CSV용)를 돌려줍니다.
 * @매개변수: opts - q(검색어)·sort(정렬)·page/pageSize(선택)·withOrders(주문 포함 여부)
 *           tab(선택) - 주면 그 칸(활성/탈퇴) 회원만. 안 주면 전부(관리자 통합 검색)
 *           withTabCounts(선택) - tab과 함께 주면 두 칸의 인원도 센다(목록 화면 칸 숫자용)
 * @반환값: { users, total, tabCounts } — total은 조건에 맞는 전체 인원, tabCounts는 withTabCounts일 때만
 */
export async function fetchUserList(opts: {
  q: string
  sort: UserSort
  page?: number
  pageSize?: number
  withOrders?: boolean
  tab?: UserTab
  withTabCounts?: boolean
}): Promise<{ users: UserListRow[]; total: number; tabCounts?: Record<UserTab, number> }> {
  const adminClient = createAdminClient()
  const q = opts.q.trim()

  // 이메일 맵 — 표시·검색 공용(기존 관례와 동일한 1000명 한도).
  // 아래 이름 검색·본 조회와 함께 돌리려고 먼저 출발시킨다. 실패하면 빈 표 — 이메일 없이도 목록은 그린다.
  const emailMapPromise = adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
    .then(({ data }) => new Map<string, string>(data.users.map((u) => [u.id, u.email ?? ''])))
    .catch(() => new Map<string, string>())

  // 검색 — 이름 매칭(id)과 이메일 매칭(id)의 합집합. 대상 0명이면 빈 결과.
  let idFilter: string[] | null = null
  if (q) {
    // LIKE 와일드카드(%·_·\)는 이스케이프해 글자 그대로 찾는다(관리자 로그 화면과 같은 규칙)
    const likeSafe = q.slice(0, 80).replace(/[\\%_]/g, (m) => `\\${m}`)
    const ids = new Set<string>()
    const [{ data: nameRows, error: nameErr }, emailMap] = await Promise.all([
      adminClient.from('profiles').select('id').ilike('name', `%${likeSafe}%`),
      emailMapPromise,
    ])
    // 오류를 삼키면 "검색 결과 없음"으로 위장된다 — 실패는 실패로 표면화(검증 도구 지적)
    if (nameErr) throw new Error(`회원 이름 검색 실패: ${nameErr.message}`)
    ;(nameRows ?? []).forEach((r) => ids.add(r.id))
    const lowered = q.toLowerCase()
    for (const [id, email] of emailMap) {
      if (email.toLowerCase().includes(lowered)) ids.add(id)
    }
    idFilter = [...ids]
    if (idFilter.length === 0) return { users: [], total: 0, ...(opts.tab && opts.withTabCounts ? { tabCounts: { active: 0, withdrawn: 0 } } : {}) }
  }

  // 칸 나눔 — 탈퇴는 status='inactive'. 활성은 그 밖 전부(status가 빈 옛 줄도 활성으로 본다 — 아래 매핑과 같은 규칙)
  const ACTIVE_OR = 'status.is.null,status.neq.inactive'

  // 두 칸 인원 — 같은 검색 조건으로 센다(다른 칸에 찾는 사람이 있으면 숫자로 보이게). 목록 화면만 쓴다(CSV는 안 셈)
  const countTab = async (t: UserTab): Promise<number> => {
    let c = adminClient.from('profiles').select('id', { count: 'exact', head: true })
    if (idFilter) c = c.in('id', idFilter)
    c = t === 'withdrawn' ? c.eq('status', 'inactive') : c.or(ACTIVE_OR)
    const { count: n, error } = await c
    if (error) throw new Error(`회원 수 조회 실패: ${error.message}`)
    return n ?? 0
  }
  const tabCountsPromise = (async () => {
    if (!opts.tab || !opts.withTabCounts) return undefined
    const [active, withdrawn] = await Promise.all([countTab('active'), countTab('withdrawn')])
    return { active, withdrawn }
  })()
  // 본 조회가 먼저 실패해 아래 await에 닿지 못해도 처리 안 된 거부로 새지 않게(오류는 아래 await에서 그대로 던진다)
  tabCountsPromise.catch(() => {})

  // 본 조회 — 정렬·(선택) 페이지
  let query = adminClient
    .from('profiles')
    .select('id, name, role, created_at, status, payout_account_number', { count: 'exact' })
  if (idFilter) query = query.in('id', idFilter)
  if (opts.tab) query = opts.tab === 'withdrawn' ? query.eq('status', 'inactive') : query.or(ACTIVE_OR)
  query = opts.sort === 'name'
    ? query.order('name', { ascending: true, nullsFirst: false })
    : query.order('created_at', { ascending: false })
  if (opts.page && opts.pageSize) {
    const offset = (opts.page - 1) * opts.pageSize
    query = query.range(offset, offset + opts.pageSize - 1)
  }
  const { data: profiles, count, error: listErr } = await query
  if (listErr) throw new Error(`회원 목록 조회 실패: ${listErr.message}`)
  const rows = profiles ?? []
  const emailMap = await emailMapPromise

  // 주문 — 이번에 돌려줄 사용자 것만 조회(전 회원 주문을 통째로 받지 않는다)
  const ordersMap = new Map<string, UserOrderRow[]>()
  if (opts.withOrders && rows.length > 0) {
    const pageIds = rows.map((p) => p.id)
    const { data: orders, error: ordersErr } = await adminClient
      .from('orders')
      .select('id, user_id, amount, currency, status, created_at')
      .in('user_id', pageIds)
      .order('created_at', { ascending: false })
    if (ordersErr) throw new Error(`회원 주문 조회 실패: ${ordersErr.message}`)

    // 구독 취소 사유 — 이 주문들 것만
    const orderIds = (orders ?? []).map((o) => o.id)
    const cancelReasonMap = new Map<string, string>()
    if (orderIds.length > 0) {
      const { data: cancelledSubs } = await adminClient
        .from('subscriptions')
        .select('order_id, cancellation_reason')
        .in('order_id', orderIds)
        .not('cancellation_reason', 'is', null)
      ;(cancelledSubs ?? []).forEach((s) => {
        if (s.order_id && s.cancellation_reason) {
          cancelReasonMap.set(s.order_id as string, s.cancellation_reason as string)
        }
      })
    }

    ;(orders ?? []).forEach((o) => {
      const list = ordersMap.get(o.user_id) ?? []
      list.push({ ...o, cancelReason: cancelReasonMap.get(o.id) ?? null })
      ordersMap.set(o.user_id, list)
    })
  }

  const users: UserListRow[] = rows.map((p) => ({
    id:         p.id,
    name:       p.name ?? '',
    email:      emailMap.get(p.id) ?? '—',
    role:       p.role ?? 'user',
    created_at: p.created_at,
    status:     (p.status as string) ?? 'active',
    hasPayout:  !!(p.payout_account_number as string | null),
    orders:     ordersMap.get(p.id) ?? [],
  }))

  const tabCounts = await tabCountsPromise
  return { users, total: count ?? users.length, ...(tabCounts ? { tabCounts } : {}) }
}
