/**
 * @파일: admin/support/[id]/page.tsx
 * @설명: 지원 티켓 상세 — 메시지 스레드 및 답변 기능
 */

import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import ReplyForm, { type ReplyResult } from './ReplyForm'
import TicketStatusButton from './TicketStatusButton'
import CustomerInfo from './CustomerInfo'
import { CANNED_KEY, DEFAULT_CANNED } from '@/lib/support-canned'
import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { sendEmail, supportReplyEmailHtml } from '@/lib/email'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import { supportCategoryLabel, supportPriorityLabel, supportStatusLabel } from '@/lib/support-categories'
import { safeDownloadName } from '@/lib/attachment'
import { logAdminActivity, currentUserIdForLog } from '@/lib/adminActivityLog'
import { requireAdminPage } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'

export const metadata = { title: '고객지원 티켓 상세' }

function fmtDate(d: string) {
  return new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

const statusColors: Record<string, string> = {
  open: 'text-caution bg-caution-soft border-caution/20',
  answered: 'text-info bg-info-soft border-info/20',
  closed: 'text-ink-soft bg-paper-shade border-rule',
}

export default async function TicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdminPage()
  const { id } = await params
  const adminClient = createAdminClient()

  // category 칸 포함으로 먼저 조회 — 칸이 아직 없으면(062 미적용) 빼고 재시도
  let { data: ticket } = await adminClient
    .from('support_tickets')
    .select('id, user_id, subject, status, priority, category, created_at')
    .eq('id', id)
    .single()
  if (!ticket) {
    ;({ data: ticket } = await adminClient
      .from('support_tickets')
      .select('id, user_id, subject, status, priority, created_at')
      .eq('id', id)
      .single())
  }

  if (!ticket) notFound()
  const ticketCategory = (ticket as { category?: string | null }).category ?? null

  // 읽음 처리
  await adminClient.from('support_tickets').update({ is_read: true }).eq('id', id)

  /** 답글 행 공통 형태 — 첨부 칸은 062 적용 전이면 빠질 수 있어 선택 필드 */
  type ReplyRow = {
    id: string; user_id: string | null; is_admin: boolean; message: string; created_at: string
    attachment_path?: string | null; attachment_name?: string | null; attachment_size?: number | null
  }

  // 첨부 칸 포함으로 먼저 조회 — 칸이 아직 없으면(062 미적용) 빼고 재시도
  let replies: ReplyRow[] = []
  {
    const first = await adminClient
      .from('support_replies')
      .select('id, user_id, is_admin, message, created_at, attachment_path, attachment_name, attachment_size')
      .eq('ticket_id', id)
      .order('created_at', { ascending: true })
    if (first.error) {
      const fallback = await adminClient
        .from('support_replies')
        .select('id, user_id, is_admin, message, created_at')
        .eq('ticket_id', id)
        .order('created_at', { ascending: true })
      replies = (fallback.data ?? []) as ReplyRow[]
    } else {
      replies = (first.data ?? []) as ReplyRow[]
    }
  }

  // 첨부 서명 주소 — 비공개 버킷이라 이 주소로만 열린다(1시간 유효).
  // 관리자 화면 서버에서만 발급하므로 로그인 관리자 외에는 만들 수 없다.
  // 내려받기 파일명은 서버가 재조립한다 — 원본명을 그대로 쓰면 특수문자(#·&)에 주소가
  // 깨지고, 저장 시 확인된 확장자를 끝에 강제해 위장 파일명을 무력화한다(검증 도구 지적).
  const attachmentUrlMap = new Map<string, string>()
  for (const r of replies) {
    const path = r.attachment_path
    const name = r.attachment_name
    if (!path) continue
    const ext = path.includes('.') ? (path.split('.').pop() ?? '') : ''
    try {
      const { data: signed } = await adminClient.storage
        .from('support-attachments')
        .createSignedUrl(path, 3600, { download: safeDownloadName(name ?? 'attachment', ext) })
      if (signed?.signedUrl) attachmentUrlMap.set(r.id, signed.signedUrl)
    } catch { /* 주소 발급 실패 시 파일명만 표시(아래 렌더) */ }
  }

  // 자주 쓰는 답변(설정 값) — 값이 아직 없을 때만 초안. 비워 저장했으면 빈 값 그대로(2026-12-14 수정계획 5-7)
  const { data: cannedRow } = await adminClient.from('front_settings').select('value').eq('key', CANNED_KEY).maybeSingle()
  const cannedText = cannedRow ? (cannedRow.value ?? '') : DEFAULT_CANNED

  // 사용자 이메일 조회
  let userEmail = '—'
  try {
    const { data: { user: authUser } } = await adminClient.auth.admin.getUserById(ticket.user_id)
    userEmail = authUser?.email ?? '—'
  } catch { /* 무시 */ }

  /**
   * @함수명: handleReply
   * @설명: 관리자 답변을 저장하고 티켓 상태를 바꾼 뒤 고객에게 알림 메일을 보냅니다.
   *        실패를 예외로 던지지 않고 결과값으로 돌려줍니다 — 운영 환경에서는 서버 예외 문구가
   *        일반 문구로 바뀌어, 화면이 "저장은 됐다"는 사실을 알 수 없게 되기 때문입니다.
   *        사유(reason)는 화면에 그대로 보여줄 한국어 문장만 담습니다. DB 오류 원문은 영문이라
   *        서버 기록에만 남깁니다.
   * @매개변수: message - 답변 내용 / close - 답변 후 티켓을 닫을지 여부
   * @반환값: 전부 성공 / 상태 표시만 실패 / 알림 메일만 실패 / 답변 저장 실패 네 가지 중 하나
   */
  async function handleReply(message: string, close: boolean): Promise<ReplyResult> {
    'use server'
    // 권한 확인도 같은 결과값 방식으로 통일한다 — 이 파일에 예외로 알리는 기능을 남기지 않는다.
    const denied = await guardAdmin()
    if (denied) return denied
    const client = createAdminClient()
    const serverClient = await createClient()
    const { data: { user: currentUser } } = await serverClient.auth.getUser()

    // 답변 저장이 실패하면 여기서 멈춘다 — 저장도 안 됐는데 티켓이 "답변됨"이 되고
    // 고객에게 알림 메일까지 나가면, 고객은 없는 답변을 보러 오게 된다.
    const { error: replyErr } = await client.from('support_replies').insert({
      ticket_id: id,
      user_id: currentUser?.id,
      is_admin: true,
      message,
    })
    if (replyErr) {
      console.error('[support] 답변 저장 실패:', replyErr.message)
      // 아직 아무것도 나가지 않았으므로 관리자가 그대로 다시 시도해도 안전하다.
      return { status: 'save_failed', reason: '답변을 저장하지 못했습니다.' }
    }

    // ★ 여기서부터 답변은 이미 저장됐다. 무엇이 실패하든 재전송을 유도하면 안 된다 —
    //   다시 보내면 답변이 두 번 저장되고 고객에게 메일도 두 번 간다.
    const { error: statusErr } = await client
      .from('support_tickets')
      .update({ status: close ? 'closed' : 'answered' })
      .eq('id', id)
    if (statusErr) {
      console.error('[support] 티켓 상태 변경 실패:', statusErr.message)
      // 여기서 중단하지 않는다. 상태 표시가 틀린 것보다, 답변이 고객에게 안 가는 것이 더 나쁘다.
    } else if (currentUser?.id) {
      // 감사 기록 — 상태 변경 사실만 남긴다(답변 본문은 절대 남기지 않음)
      await logAdminActivity({
        adminUserId: currentUser.id,
        action: 'support.status_change',
        targetType: 'support_ticket',
        targetId: id,
        detail: { from: ticket?.status ?? null, to: close ? 'closed' : 'answered', via: 'reply' },
      })
    }

    // 사용자에게 답변 알림 이메일 발송.
    // 메일만 실패한 경우는 답변을 되돌리지 않는다 — 답변은 고객이 대시보드에서 볼 수 있고,
    // 되돌리면 관리자가 작성한 내용이 사라져 더 나쁘다. 실패는 sendEmail이 모니터링 로그에
    // 남기므로 관리자 → 모니터링 로그에서 확인하고 다른 경로로 연락할 수 있다.
    // 메일이 실제로 나갔는지 따로 기억한다 — 안 나갔는데 "전송됐다"고 알리면 관리자가
    // 고객이 답변을 받은 줄 알고 그대로 넘어간다.
    let mailReason = ''
    if (!ticket || userEmail === '—') {
      mailReason = '고객 이메일 주소를 확인할 수 없어 알림 메일을 보내지 못했습니다.'
      console.error('[support] 답변 알림 메일 미발송 — 고객 이메일 주소 확인 불가(답변은 저장됨)')
    } else {
      try {
        await sendEmail({
          to: userEmail,
          subject: `Re: ${ticket.subject}`,
          html: supportReplyEmailHtml(ticket.subject, message, 'CoreZent'),
        })
      } catch (mailErr) {
        mailReason = '알림 메일이 나가지 않았습니다.'
        console.error('[support] 답변 알림 메일 발송 실패(답변은 저장됨):', mailErr instanceof Error ? mailErr.message : String(mailErr))
      }
    }

    revalidatePath(`/admin/support/${id}`)

    // 상태 표시 실패가 먼저다(기존 갈래 유지). 상태는 됐는데 메일만 못 나간 경우가 새 갈래다.
    if (statusErr) return { status: 'sent_but_status_failed', reason: '티켓 상태 표시를 바꾸지 못했습니다.' }
    if (mailReason) return { status: 'saved_mail_failed', reason: mailReason }
    return { status: 'ok' }
  }

  /**
   * @함수명: closeTicket
   * @설명: 티켓을 닫습니다. 실패를 예외로 던지지 않고 결과값으로 돌려줍니다 — 예전에는 예외가
   *        화면 전체를 오류 화면으로 바꾸면서 DB 오류 원문(영문)을 그대로 보여줬습니다.
   * @반환값: 성공 / 권한 없음 / 처리 실패 세 가지 중 하나
   */
  async function closeTicket(): Promise<AdminActionResult> {
    'use server'
    const denied = await guardAdmin()
    if (denied) return denied
    const client = createAdminClient()
    const { error } = await client.from('support_tickets').update({ status: 'closed' }).eq('id', id)
    if (error) return dbFailure('티켓 닫기', error)
    // 감사 기록 — 상태 변경만(조회·기록이 실패해도 닫기는 이미 성공, 조용히 넘어감)
    const actor = await currentUserIdForLog()
    if (actor) {
      await logAdminActivity({
        adminUserId: actor,
        action: 'support.status_change',
        targetType: 'support_ticket',
        targetId: id,
        detail: { from: ticket?.status ?? null, to: 'closed' },
      })
    }
    revalidatePath(`/admin/support/${id}`)
    return { status: 'ok' }
  }

  /**
   * @함수명: reopenTicket
   * @설명: 닫힌 티켓을 다시 엽니다. closeTicket과 같은 방식으로 결과값을 돌려줍니다.
   * @반환값: 성공 / 권한 없음 / 처리 실패 세 가지 중 하나
   */
  async function reopenTicket(): Promise<AdminActionResult> {
    'use server'
    const denied = await guardAdmin()
    if (denied) return denied
    const client = createAdminClient()
    const { error } = await client.from('support_tickets').update({ status: 'open' }).eq('id', id)
    if (error) return dbFailure('티켓 다시 열기', error)
    // 감사 기록 — 상태 변경만(조회·기록이 실패해도 다시 열기는 이미 성공, 조용히 넘어감)
    const actor = await currentUserIdForLog()
    if (actor) {
      await logAdminActivity({
        adminUserId: actor,
        action: 'support.status_change',
        targetType: 'support_ticket',
        targetId: id,
        detail: { from: ticket?.status ?? null, to: 'open' },
      })
    }
    revalidatePath(`/admin/support/${id}`)
    return { status: 'ok' }
  }

  return (
    <PageContainer variant="admin">
      <div className="max-w-4xl lg:max-w-6xl space-y-6">
        {/* 뒤로 + 헤더 */}
        <div>
          <Link href="/admin/support" className="text-sm text-ink-faint hover:text-ink-soft transition-colors">
            ← 회원 문의 목록
          </Link>
          <div className="mt-3 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-ink font-serif">{ticket.subject}</h1>
              <p className="text-sm text-ink-soft mt-1">
                보낸 사람 <span className="text-ink">{userEmail}</span> · {fmtDate(ticket.created_at)}
                {ticketCategory && <> · 유형 <span className="text-ink">{supportCategoryLabel(ticketCategory)}</span></>}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border capitalize ${statusColors[ticket.status] ?? 'text-ink-soft bg-paper-shade border-rule'}`}>
                {supportStatusLabel(ticket.status)}
              </span>
              <span className="text-xs text-ink-faint capitalize">우선순위 {supportPriorityLabel(ticket.priority)}</span>
            </div>
          </div>
        </div>

        {/* 본문(왼쪽) + 고객 정보(오른쪽, 좁은 화면에서는 위) — 2026-12-14 수정계획 5-7 */}
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="space-y-6 min-w-0">
        {/* 빠른 액션 */}
        <div className="flex items-center gap-2">
          {ticket.status !== 'closed' ? (
            <TicketStatusButton
              label="티켓 닫기"
              action={closeTicket}
              className="text-xs text-ink-soft hover:text-ink border border-rule hover:border-mark/40 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
            />
          ) : (
            <TicketStatusButton
              label="티켓 다시 열기"
              action={reopenTicket}
              className="text-xs text-caution hover:brightness-110 border border-caution/20 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
            />
          )}
        </div>

        {/* 메시지 스레드 */}
        <div className="space-y-3">
          {replies.length === 0 ? (
            <EmptyState boxed message="아직 메시지가 없습니다." />
          ) : (
            replies.map((reply) => (
              <div
                key={reply.id}
                className={`border rounded-card p-5 ${
                  reply.is_admin
                    ? 'border-mark/20 bg-mark/5 ml-8'
                    : 'border-rule bg-paper-raised'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className={`text-xs font-semibold ${reply.is_admin ? 'text-mark' : 'text-ink'}`}>
                    {reply.is_admin ? '🛡 관리자' : userEmail}
                  </span>
                  <span className="text-xs text-ink-faint">{fmtDate(reply.created_at)}</span>
                </div>
                <p className="text-sm text-ink-soft leading-relaxed whitespace-pre-wrap">{reply.message}</p>
                {/* 첨부 — 서명 주소가 있으면 내려받기 링크, 발급 실패 시 파일명만 */}
                {(() => {
                  const name = reply.attachment_name
                  const size = reply.attachment_size
                  if (!name) return null
                  const url = attachmentUrlMap.get(reply.id)
                  return (
                    <p className="mt-3 text-xs">
                      {url ? (
                        <a href={url} className="inline-flex items-center gap-1.5 text-mark hover:text-ink border border-mark/30 hover:border-mark/60 px-2.5 py-1.5 rounded-lg transition-colors">
                          📎 {name}{typeof size === 'number' ? ` (${(size / 1024).toFixed(0)} KB)` : ''}
                        </a>
                      ) : (
                        <span className="text-ink-faint">📎 {name} — 내려받기 주소를 만들지 못했습니다. 새로고침해 주세요.</span>
                      )}
                    </p>
                  )
                })()}
              </div>
            ))
          )}
        </div>

        {/* 답변 폼 */}
        {ticket.status !== 'closed' && (
          <ReplyForm onSubmit={handleReply} cannedText={cannedText} />
        )}
        </div>

        <div className="order-first lg:order-none">
          {/* 다른 DB(앱 DB)까지 읽어 느릴 수 있어 따로 늦게 그린다 — 문의 본문·답변 칸은 먼저 보인다 */}
          <Suspense fallback={<div className="border border-rule bg-paper-raised rounded-card p-4 text-xs text-ink-faint">고객 정보를 불러오는 중…</div>}>
            <CustomerInfo userId={ticket.user_id} email={userEmail} />
          </Suspense>
        </div>
        </div>
      </div>
    </PageContainer>
  )
}
