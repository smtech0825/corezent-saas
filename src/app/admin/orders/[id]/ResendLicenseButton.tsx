'use client'

/**
 * @컴포넌트: ResendLicenseButton
 * @설명: 계좌이체 지니워크 주문 상세의 [라이선스 메일 다시 보내기] — 이미 발급한 키를 앱 DB에
 *        빠짐없이 등록하고 고객 안내 메일(가이드 PDF 첨부)을 다시 보낸다. 새 키는 만들지 않는다.
 *        결과(성공·경고·실패)는 버튼 아래에 그대로 보여 준다(조용한 실패 금지).
 */

import { useState } from 'react'
import { Loader2, Mail } from 'lucide-react'
import { resendLicenseMail } from './actions'

export default function ResendLicenseButton({ orderId }: { orderId: string }) {
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function run() {
    if (!window.confirm('이 주문의 라이선스를 앱에 다시 확인하고 고객에게 안내 메일을 다시 보낼까요?')) return
    setLoading(true)
    setMsg(null)
    try {
      const res = await resendLicenseMail(orderId)
      setMsg(res.ok ? { ok: true, text: res.message } : { ok: false, text: res.error })
    } catch {
      setMsg({ ok: false, text: '처리 중 오류가 발생했습니다.' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mt-3 pt-3 border-t border-rule/60">
      <button
        type="button"
        onClick={run}
        disabled={loading}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink border border-rule hover:border-mark hover:text-mark px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
      >
        {loading ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
        라이선스 메일 다시 보내기
      </button>
      <p className="text-xs text-ink-faint mt-1.5">앱 등록이 빠진 키를 다시 등록하고 안내 메일을 다시 보냅니다. 새 키는 만들지 않습니다.</p>
      {msg && <p className={`text-xs mt-1.5 ${msg.ok ? 'text-ok' : 'text-danger'}`} role="status">{msg.text}</p>}
    </div>
  )
}
