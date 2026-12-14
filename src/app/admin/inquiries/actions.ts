'use server'

/**
 * @파일: admin/inquiries/actions.ts
 * @설명: 비회원 문의 「답변함」 표시·되돌리기(수정계획 5-6, 마이그레이션 072).
 *        답장은 메일로 보내므로 사이트는 보냈는지 모른다 — 관리자가 직접 표시한다. 누를 때마다 작업 기록을 남긴다.
 */

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdminOrThrow } from '@/lib/require-admin'
import { logAdminActivity } from '@/lib/adminActivityLog'

/**
 * @함수명: setInquiryAnswered
 * @설명: 비회원 문의 한 건을 답변함으로 표시하거나(answered=true) 되돌립니다.
 * @매개변수: id - 문의 번호 / answered - true면 표시, false면 되돌리기
 * @반환값: 실패면 화면에 보여 줄 문구, 성공이면 null
 */
export async function setInquiryAnswered(id: string, answered: boolean): Promise<string | null> {
  let adminId: string
  try {
    adminId = await requireAdminOrThrow()
  } catch {
    return '관리자만 할 수 있습니다. 다시 로그인해 주세요.'
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return '문의를 찾지 못했습니다. 화면을 새로 고쳐 주세요.'

  const { data, error } = await createAdminClient()
    .from('inquiries')
    .update(answered ? { answered_at: new Date().toISOString(), answered_by: adminId } : { answered_at: null, answered_by: null })
    .eq('id', id)
    .select('subject')
    .maybeSingle()
  if (error) {
    console.error('[inquiries] 답변 표시 실패:', error.message)
    return '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
  }
  if (!data) return '문의를 찾지 못했습니다. 화면을 새로 고쳐 주세요.'

  await logAdminActivity({
    adminUserId: adminId,
    action: answered ? 'inquiry.mark_answered' : 'inquiry.unmark_answered',
    targetType: 'inquiry',
    targetId: id,
    detail: { subject: String(data.subject).slice(0, 80) },
  })
  revalidatePath('/admin/inquiries')
  revalidatePath('/admin')
  return null
}
