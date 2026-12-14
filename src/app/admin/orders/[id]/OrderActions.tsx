'use client'

/**
 * @컴포넌트: OrderActions
 * @설명: 관리자 주문 상세의 환불/구독취소 액션 버튼.
 *        확인은 공용 확인창(5-8) — 환불은 실제 돈이 나가므로 금액 표시 + 「환불」 직접 입력을 요구한다.
 *        이미 환불/취소된 대상은 버튼 비활성. 실패는 확인창 안에 그대로 보여 주고 창을 닫지 않는다(조용한 실패 금지).
 */

import { useRouter } from 'next/navigation'
import { RotateCcw, XCircle } from 'lucide-react'
import { refundOrder, cancelSubscriptionForOrder } from './actions'
import { useConfirm } from '@/components/admin/ConfirmDialog'

const REFUND_WORD = '환불'

interface Props {
  orderId: string
  orderStatus: string
  hasLsOrderId: boolean
  amountLabel: string
  canCancelSub: boolean
}

export default function OrderActions({ orderId, orderStatus, hasLsOrderId, amountLabel, canCancelSub }: Props) {
  const router = useRouter()
  const confirm = useConfirm()
  const alreadyRefunded = orderStatus === 'refunded'
  const orderRow = { label: '주문', value: `#${orderId.slice(0, 8).toUpperCase()}`, mono: true }

  /** 전액 환불 — 「환불」을 입력해야 실행 버튼이 켜진다 */
  async function openRefund() {
    const ok = await confirm({
      title: '전액 환불할까요?',
      rows: [orderRow, { label: '금액', value: amountLabel }],
      body: '실제 돈이 나가며 되돌릴 수 없습니다.',
      typeWord: REFUND_WORD,
      action: '전액 환불하기',
      danger: true,
      run: async () => {
        const res = await refundOrder(orderId)
        return res.ok ? null : res.error
      },
    })
    if (ok) router.refresh()
  }

  /** 구독 취소 — 결제 기간 끝까지는 이용 가능 */
  async function openCancel() {
    const ok = await confirm({
      title: '구독을 취소할까요?',
      rows: [orderRow],
      body: '결제 기간이 끝날 때까지는 이용할 수 있고, 그 뒤로 갱신되지 않습니다.',
      action: '구독 취소하기',
      danger: true,
      run: async () => {
        const res = await cancelSubscriptionForOrder(orderId)
        return res.ok ? null : res.error
      },
    })
    if (ok) router.refresh()
  }

  return (
    <section className="border border-rule bg-paper-raised rounded-card p-5">
      <h2 className="text-sm font-semibold text-ink mb-1.5">주문 처리</h2>
      <p className="text-xs text-ink-faint mb-4">환불·구독 취소는 실제 결제/구독에 반영됩니다. 신중히 진행하세요.</p>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={openRefund}
          disabled={alreadyRefunded || !hasLsOrderId}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-danger border border-danger/30 hover:border-danger/60 hover:bg-danger-soft px-4 py-2 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <RotateCcw size={14} />
          {alreadyRefunded ? '환불됨' : '전액 환불'}
        </button>

        {canCancelSub && (
          <button
            type="button"
            onClick={openCancel}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-caution border border-caution/30 hover:border-caution/60 hover:bg-caution-soft px-4 py-2 rounded-lg transition-colors"
          >
            <XCircle size={14} />
            구독 취소
          </button>
        )}
      </div>

      {!hasLsOrderId && !alreadyRefunded && (
        <p className="text-xs text-ink-faint mt-3">이 주문은 Lemon Squeezy order_id가 없어 API 환불이 불가합니다.</p>
      )}
    </section>
  )
}
