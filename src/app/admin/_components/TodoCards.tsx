/**
 * @컴포넌트: TodoCards
 * @설명: 관리자 개요 맨 위 「처리할 일」 카드 4장(서버 컴포넌트) — 2026-12-14 수정계획 5-2.
 *        회원 문의 답변 대기 · 입금 확인 대기 · 새 견적 요청 · 비회원 문의(최근 7일).
 *        누르면 그 일을 처리하는 목록으로 간다. 0건은 흐리게, 조회 실패는 0이 아니라 「확인 못 함」.
 *        회원 문의는 '열림' + '답변됨인데 마지막 글이 손님 것'을 함께 센다
 *        (손님이 답변 뒤 다시 써도 상태가 열림으로 돌아가지 않는다 — DB 변경 없이 글 기록으로 판정).
 */

import Link from 'next/link'
import { MessageSquare, Landmark, FileText, Inbox } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** 카드 한 장 — count가 null이면 조회 실패 */
interface Todo {
  label: string
  icon: typeof MessageSquare
  href: string
  count: number | null
  /** 숫자 아래 한 줄(선택) — 기한 지남 등 */
  note?: { text: string; href?: string; danger?: boolean }
}

/**
 * @함수명: loadTodos
 * @설명: 처리할 일 네 가지를 한 번에 센다. 하나가 실패해도 나머지는 그린다.
 * @반환값: 카드 4장 데이터
 */
async function loadTodos(): Promise<Todo[]> {
  const db = createAdminClient()
  const now = new Date()
  const weekAgo = new Date(now.getTime() - WEEK_MS).toISOString()

  const [ticketsRes, depositRes, quotesRes, inquiriesRes] = await Promise.all([
    db.from('support_tickets').select('id, status').in('status', ['open', 'answered']),
    db.from('orders').select('deposit_expires_at').eq('status', 'pending_deposit'),
    db.from('quote_requests').select('*', { count: 'exact', head: true }).eq('status', 'received'),
    db.from('inquiries').select('*', { count: 'exact', head: true }).gte('created_at', weekAgo),
  ])

  // 회원 문의 — 열림 + (답변됨 중 마지막 글이 손님 것)
  let openCount: number | null = null
  let followUps = 0
  if (!ticketsRes.error) {
    const rows = ticketsRes.data ?? []
    openCount = rows.filter((t) => t.status === 'open').length
    const answeredIds = rows.filter((t) => t.status === 'answered').map((t) => t.id as string)
    if (answeredIds.length > 0) {
      const { data: replies, error } = await db
        .from('support_replies')
        .select('ticket_id, is_admin, created_at')
        .in('ticket_id', answeredIds)
        .order('created_at', { ascending: false })
      if (error) {
        openCount = null
      } else {
        const lastByTicket = new Map<string, boolean>()
        for (const r of replies ?? []) {
          if (!lastByTicket.has(r.ticket_id as string)) lastByTicket.set(r.ticket_id as string, r.is_admin as boolean)
        }
        followUps = [...lastByTicket.values()].filter((isAdmin) => !isAdmin).length
      }
    }
  }
  const memberCount = openCount === null ? null : openCount + followUps

  // 입금 확인 대기 — 기한 지난 건은 따로
  const deposits = depositRes.error ? null : (depositRes.data ?? [])
  const overdue = deposits
    ? deposits.filter((o) => o.deposit_expires_at && new Date(o.deposit_expires_at as string) < now).length
    : 0

  return [
    {
      label: '회원 문의 답변 대기',
      icon: MessageSquare,
      // 열린 문의가 없고 다시 쓴 글만 있으면 그 탭으로 바로 보낸다
      href: openCount === 0 && followUps > 0 ? '/admin/support?status=answered&page=1' : '/admin/support?status=open&page=1',
      count: memberCount,
      note: followUps > 0
        ? { text: `답변 뒤 손님이 다시 쓴 글 ${followUps}건 (답변됨 탭)`, href: '/admin/support?status=answered&page=1' }
        : undefined,
    },
    {
      label: '입금 확인 대기',
      icon: Landmark,
      href: '/admin/orders?status=pending_deposit',
      count: deposits === null ? null : deposits.length,
      note: overdue > 0 ? { text: `입금 기한 지남 ${overdue}건`, danger: true } : undefined,
    },
    {
      label: '새 견적 요청',
      icon: FileText,
      href: '/admin/quotes',
      count: quotesRes.error ? null : (quotesRes.count ?? 0),
    },
    {
      label: '비회원 문의 · 최근 7일',
      icon: Inbox,
      href: '/admin/inquiries',
      count: inquiriesRes.error ? null : (inquiriesRes.count ?? 0),
    },
  ]
}

/** 카드 격자 — 처리할 일은 맨 위에 한 줄로 */
const GRID = 'grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4'

/** 카드 한 장 그리기 — 본문 전체가 목록 링크, 보조 줄은 따로 링크(링크 안 링크 금지) */
function TodoCard({ todo }: { todo: Todo }) {
  const Icon = todo.icon
  const failed = todo.count === null
  const zero = todo.count === 0
  return (
    <div className={`border border-rule bg-paper-raised rounded-card transition-colors hover:border-mark/40 ${zero ? 'opacity-60' : ''}`}>
      <Link href={todo.href} className="block p-4 sm:p-5">
        <span className="flex items-center gap-2 text-xs text-ink-soft">
          <Icon size={15} className={zero || failed ? 'text-ink-faint' : 'text-mark'} aria-hidden="true" />
          {todo.label}
        </span>
        <span className={`block mt-2 font-bold tabular-nums ${failed ? 'text-sm text-caution' : 'text-2xl text-ink'}`}>
          {failed ? '확인 못 함' : `${todo.count}건`}
        </span>
      </Link>
      {todo.note && (
        todo.note.href ? (
          <Link href={todo.note.href} className="block -mt-2 px-4 sm:px-5 pb-4 text-xs text-ink-soft hover:text-mark">
            {todo.note.text}
          </Link>
        ) : (
          <p className={`-mt-2 px-4 sm:px-5 pb-4 text-xs ${todo.note.danger ? 'text-danger font-medium' : 'text-ink-soft'}`}>
            {todo.note.text}
          </p>
        )
      )}
    </div>
  )
}

/** 처리할 일 카드 4장 */
export default async function TodoCards() {
  const todos = await loadTodos()
  return (
    <section aria-labelledby="todo-heading">
      <h2 id="todo-heading" className="text-sm font-semibold text-ink mb-3">처리할 일</h2>
      <div className={GRID}>
        {todos.map((t) => <TodoCard key={t.label} todo={t} />)}
      </div>
    </section>
  )
}

/** 불러오는 동안 같은 자리에 같은 모양으로 — 화면이 밀리지 않게 */
export function TodoCardsFallback() {
  const labels = ['회원 문의 답변 대기', '입금 확인 대기', '새 견적 요청', '비회원 문의 · 최근 7일']
  return (
    <section aria-label="처리할 일 불러오는 중">
      <h2 className="text-sm font-semibold text-ink mb-3">처리할 일</h2>
      <div className={GRID}>
        {labels.map((l) => (
          <div key={l} className="border border-rule bg-paper-raised rounded-card p-4 sm:p-5">
            <span className="block text-xs text-ink-soft">{l}</span>
            <span className="block mt-2 text-2xl font-bold text-ink-faint">…</span>
          </div>
        ))}
      </div>
    </section>
  )
}
