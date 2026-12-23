'use client'

/**
 * @컴포넌트: CsvExportButton
 * @설명: 회원 목록 CSV 내보내기 버튼 — 개인정보 파일이므로 공용 확인창(5-8)을 거친 뒤에만
 *        서버 액션(exportUsersCsv)을 부른다. 지금 화면의 검색·정렬·칸(활성/탈퇴) 조건 그대로 나가고,
 *        반출 기록이 서버에서 먼저 남는다(기록 실패 시 서버가 반출을 거부).
 *        실패는 확인창 안에 보여 주고 창을 닫지 않는다. 성공 안내는 버튼 옆에 잠시 띄운다
 *        (관리자 영역에는 토스트 표시 장치가 없다).
 */

import { useState } from 'react'
import { Download } from 'lucide-react'
import { exportUsersCsv } from './actions'
import type { UserSort, UserTab } from './query'
import { useConfirm } from '@/components/admin/ConfirmDialog'

export default function CsvExportButton({ q, sort, tab, total }: {
  /** 현재 화면의 검색어(없으면 빈 문자열) */
  q: string
  /** 현재 화면의 정렬 */
  sort: UserSort
  /** 현재 화면의 칸 — 활성 회원 / 탈퇴 회원 */
  tab: UserTab
  /** 현재 조건의 전체 인원(확인 창 안내용) */
  total: number
}) {
  const confirm = useConfirm()
  const [done, setDone] = useState<string | null>(null)

  /**
   * @함수명: handleExport
   * @설명: 확인창 안에서 CSV를 받아 파일로 저장합니다. 내려받기 주소는 저장이 시작될 시간을 준 뒤
   *        정리합니다(즉시 지우면 일부 브라우저에서 저장이 안 됨 — 검증 지적).
   */
  async function handleExport(): Promise<void> {
    setDone(null)
    let count = 0
    const ok = await confirm({
      title: '회원 목록을 CSV로 내보낼까요?',
      rows: [{ label: '대상', value: `${tab === 'withdrawn' ? '탈퇴 회원' : '회원'} ${q ? `중 검색 「${q}」에 맞는 ` : ''}${total}명` }],
      body: '개인정보(이름·이메일)가 담긴 파일입니다. 내려받은 파일의 보관·삭제에 유의해 주세요. 누가 언제 내보냈는지 기록이 남습니다.',
      action: 'CSV 내보내기',
      run: async () => {
        try {
          const res = await exportUsersCsv({ q, sort, tab })
          if (!res.ok) return res.reason
          const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          const today = new Date().toISOString().slice(0, 10)
          a.href = url
          a.download = `corezent-users-${today}.csv`
          document.body.appendChild(a)
          a.click()
          a.remove()
          setTimeout(() => URL.revokeObjectURL(url), 3000)
          count = res.count
          return null
        } catch {
          return 'CSV 내보내기에 실패했습니다. 잠시 후 다시 시도해 주세요.'
        }
      },
    })
    if (ok) setDone(`회원 ${count}명을 내보냈습니다. 반출 기록이 남았습니다.`)
  }

  return (
    <div className="flex flex-col items-start sm:items-end gap-1">
      <button
        onClick={handleExport}
        className="inline-flex items-center gap-1.5 text-xs text-ink-soft hover:text-ink border border-rule hover:border-mark/40 px-3 py-2.5 rounded-xl transition-colors whitespace-nowrap"
      >
        <Download size={13} aria-hidden />
        CSV 내보내기
      </button>
      {done && <span role="status" className="text-[11px] text-ok">{done}</span>}
    </div>
  )
}
