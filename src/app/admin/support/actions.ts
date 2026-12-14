'use server'

/**
 * @파일: admin/support/actions.ts
 * @설명: 회원 문의 목록에서 여러 건 한 번에 닫기·되돌리기(수정계획 5-14).
 *        문의 하나를 닫을 때([id] 화면)와 같이 상태만 바꾸고 손님에게 메일은 보내지 않는다. 한 건마다 작업 기록.
 */

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdminOrThrow } from '@/lib/require-admin'
import { logAdminActivity } from '@/lib/adminActivityLog'
import type { BulkResult, BulkRestore } from '../_components/BulkScope'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** 닫을 수 있는(= 되돌릴 때 돌아갈 수 있는) 상태 */
const LIVE = ['open', 'answered']
const DENIED = '관리자만 할 수 있습니다. 다시 로그인해 주세요.'

/** 관리자 id 또는 null */
async function adminOrNull(): Promise<string | null> {
  try { return await requireAdminOrThrow() } catch { return null }
}

/** 상태 변경 기록을 한 건씩 남긴다(기록 실패는 본 작업을 막지 않음) */
async function logChanges(adminId: string, items: Array<{ id: string; from: string; to: string }>, via: string) {
  await Promise.all(items.map((t) => logAdminActivity({
    adminUserId: adminId,
    action: 'support.status_change',
    targetType: 'support_ticket',
    targetId: t.id,
    detail: { from: t.from, to: t.to, via },
  })))
}

/**
 * @함수명: closeTickets
 * @설명: 선택한 회원 문의 중 열림·답변됨인 것만 닫습니다.
 * @매개변수: ids - 문의 번호 목록(한 번에 최대 50건)
 * @반환값: 닫은 수와 되돌리기용 이전 상태
 */
export async function closeTickets(ids: string[]): Promise<BulkResult> {
  const adminId = await adminOrNull()
  if (!adminId) return { error: DENIED, count: 0 }
  const clean = [...new Set(ids)].filter((id) => UUID.test(id)).slice(0, 50)
  if (clean.length === 0) return { error: '선택한 문의가 없습니다.', count: 0 }

  const db = createAdminClient()
  const { data, error } = await db.from('support_tickets').select('id, status').in('id', clean).in('status', LIVE)
  if (error) {
    console.error('[support] 일괄 닫기 조회 실패:', error.message)
    return { error: '닫지 못했습니다. 잠시 뒤 다시 눌러 주세요.', count: 0 }
  }
  const targets = (data ?? []) as Array<{ id: string; status: string }>
  if (targets.length === 0) return { error: '이미 닫힌 문의입니다. 화면을 새로 고쳐 주세요.', count: 0 }

  const { error: upErr } = await db.from('support_tickets')
    .update({ status: 'closed' }).in('id', targets.map((t) => t.id)).in('status', LIVE)
  if (upErr) {
    console.error('[support] 일괄 닫기 실패:', upErr.message)
    return { error: '닫지 못했습니다. 잠시 뒤 다시 눌러 주세요.', count: 0 }
  }

  await logChanges(adminId, targets.map((t) => ({ id: t.id, from: t.status, to: 'closed' })), 'bulk')
  revalidatePath('/admin/support')
  revalidatePath('/admin')
  return { error: null, count: targets.length, restore: targets.map((t) => ({ id: t.id, from: t.status })) }
}

/**
 * @함수명: reopenTickets
 * @설명: 방금 일괄로 닫은 문의를 닫기 전 상태로 돌립니다. 그 사이 다시 열린 문의는 건드리지 않습니다.
 * @매개변수: restore - closeTickets가 돌려준 이전 상태 목록
 * @반환값: 실패면 화면 문구, 성공이면 null
 */
export async function reopenTickets(restore: BulkRestore[]): Promise<string | null> {
  const adminId = await adminOrNull()
  if (!adminId) return DENIED
  const items = restore.filter((r) => UUID.test(r.id) && LIVE.includes(r.from)).slice(0, 50)
  if (items.length === 0) return '되돌릴 문의가 없습니다.'

  const db = createAdminClient()
  const changed: Array<{ id: string; from: string; to: string }> = []
  for (const status of LIVE) {
    const ids = items.filter((r) => r.from === status).map((r) => r.id)
    if (ids.length === 0) continue
    const { data, error } = await db.from('support_tickets')
      .update({ status }).in('id', ids).eq('status', 'closed').select('id')
    if (error) {
      console.error('[support] 일괄 닫기 되돌리기 실패:', error.message)
      return '되돌리지 못했습니다. 문의를 하나씩 열어 [다시 열기]를 눌러 주세요.'
    }
    for (const row of data ?? []) changed.push({ id: row.id as string, from: 'closed', to: status })
  }

  await logChanges(adminId, changed, 'bulk_undo')
  revalidatePath('/admin/support')
  revalidatePath('/admin')
  return null
}
