/**
 * @파일: api/admin/orders/confirm-deposit/route.ts
 * @설명: 계좌이체 입금 확인(관리자 전용) — pending_deposit 주문을 status='paid'로 전환하고
 *        deposit_confirmed_at을 기록한다. 지니워크 주문이면 라이선스 발급·앱 DB 등록·안내 메일까지
 *        이어서 처리한다(lib/bank-transfer-license.ts). 다른 제품은 예전처럼 상태만 바꾼다.
 *        같은 orders·licenses 행이므로 사용자 대시보드에는 별도 동기화 없이 자동 반영된다.
 */

import { requireAdmin } from '@/lib/require-admin'
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { logAdminActivity } from '@/lib/adminActivityLog'
import { confirmDepositAndIssue } from '@/lib/bank-transfer-license'

export async function POST(request: Request) {
  try {
    const gate = await requireAdmin()
    if (!gate.ok) return gate.response

    const { orderId } = (await request.json()) as { orderId?: string }
    if (!orderId) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
    }

    const result = await confirmDepositAndIssue(orderId)
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    // 감사 기록(실패해도 본 처리는 이미 성공 — 헬퍼가 조용히 넘어감). 키는 앞 8자만.
    await logAdminActivity({
      adminUserId: gate.userId,
      action: 'order.confirm_deposit',
      targetType: 'order',
      targetId: orderId,
      detail: { from: 'pending_deposit', to: 'paid', licenses: result.issued, keys: result.keyHeads, warnings: result.warnings },
    })

    revalidatePath('/admin/orders')
    revalidatePath('/admin/licenses')
    return NextResponse.json({ ok: true, issued: result.issued, warnings: result.warnings })
  } catch (err) {
    console.error('[confirm-deposit]', err instanceof Error ? err.message : String(err))
    return NextResponse.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 })
  }
}
