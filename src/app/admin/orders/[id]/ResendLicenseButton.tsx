'use client'

/**
 * @컴포넌트: ResendLicenseButton
 * @설명: 계좌이체 지니워크 주문 상세의 버튼.
 *        키가 있으면 [라이선스 메일 다시 보내기] — 앱 DB 등록을 빠짐없이 맞추고 안내 메일을 다시 보낸다.
 *        키가 없으면(발급 중 끊김) [라이선스 발급하고 메일 보내기] — 이때 새로 만든다.
 *        결과(성공·경고·실패)는 버튼 아래에 색을 나눠 그대로 보여 준다(조용한 실패 금지).
 */

import { useState } from 'react'
import { Loader2, Mail } from 'lucide-react'
import { resendLicenseMail } from './actions'
import { useConfirm } from '@/components/admin/ConfirmDialog'

export default function ResendLicenseButton({ orderId, hasKeys }: { orderId: string; hasKeys: boolean }) {
  const [loading, setLoading] = useState(false)
  const confirm = useConfirm()
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null)

  const label = hasKeys ? '라이선스 메일 다시 보내기' : '라이선스 발급하고 메일 보내기'
  async function run() {
    const ok = await confirm(hasKeys
      ? {
          title: '라이선스 메일을 다시 보낼까요?',
          rows: [{ label: '주문', value: `#${orderId.slice(0, 8).toUpperCase()}`, mono: true }],
          body: '이 주문의 라이선스가 앱에 등록돼 있는지 다시 맞추고, 고객에게 안내 메일을 다시 보냅니다. 새 키는 만들지 않습니다.',
          action: '메일 다시 보내기',
        }
      : {
          title: '새 키를 만들어 보낼까요?',
          rows: [{ label: '주문', value: `#${orderId.slice(0, 8).toUpperCase()}`, mono: true }],
          body: '이 주문에는 사이트에 기록된 라이선스가 없습니다. 새 키를 만들어 고객에게 보냅니다.\n이미 직접 키를 보내셨다면 그만두기를 눌러 주세요.',
          action: '키 발급하고 메일 보내기',
          danger: true,
        })
    if (!ok) return
    setLoading(true)
    setMsg(null)
    try {
      const res = await resendLicenseMail(orderId)
      setMsg(res.ok ? { tone: res.warn ? 'warn' : 'ok', text: res.message } : { tone: 'error', text: res.error })
    } catch {
      setMsg({ tone: 'error', text: '처리 중 오류가 발생했습니다.' })
    } finally {
      setLoading(false)
    }
  }

  const toneCls = msg?.tone === 'ok' ? 'text-ok' : msg?.tone === 'warn' ? 'text-caution' : 'text-danger'

  return (
    <div className="mt-3 pt-3 border-t border-rule/60">
      <button
        type="button"
        onClick={run}
        disabled={loading}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink border border-rule hover:border-mark hover:text-mark px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
      >
        {loading ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
        {label}
      </button>
      <p className="text-xs text-ink-faint mt-1.5">
        {hasKeys
          ? '앱 등록이 빠진 키를 다시 등록하고 안내 메일(가이드 PDF 첨부)을 다시 보냅니다. 새 키는 만들지 않습니다.'
          : '입금 확인 중 끊겨 키가 만들어지지 않은 주문입니다. 누르면 키를 만들고 안내 메일을 보냅니다.'}
      </p>
      {msg && <p className={`text-xs mt-1.5 ${toneCls}`} role="status">{msg.text}</p>}
    </div>
  )
}
