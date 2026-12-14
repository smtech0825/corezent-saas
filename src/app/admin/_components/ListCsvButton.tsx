'use client'

/**
 * @컴포넌트: ListCsvButton
 * @설명: 목록 화면의 「CSV 내보내기」 버튼 — 키 목록·기관 계약이 함께 쓴다(2026-12-14 수정계획 5-11).
 *        회원 CSV 버튼(users/CsvExportButton)과 같은 순서: 공용 확인창 → 창 안에서 서버 내보내기 →
 *        실패는 창 안에 보여 주고 닫지 않음 → 성공 안내는 버튼 아래 한 줄.
 *        run은 화면 조건을 미리 묶어 둔 서버 액션이다(서버가 조건을 다시 검사한다).
 */

import { useState } from 'react'
import { Download } from 'lucide-react'
import { useConfirm } from '@/components/admin/ConfirmDialog'

interface Props {
  /** 확인창 제목 */
  title: string
  /** 확인창 대상 요약 줄 */
  rows: { label: string; value: string }[]
  /** 확인창 안내 문장 */
  body: string
  /** 파일 이름 앞부분 — 뒤에 날짜가 붙는다 */
  filename: string
  /** 성공 안내에 쓸 단위+조사(예: 「개를」「곳을」) */
  unit: string
  /** 화면 조건을 묶어 둔 서버 내보내기 */
  run: () => Promise<{ ok: true; csv: string; count: number } | { ok: false; reason: string }>
}

export default function ListCsvButton({ title, rows, body, filename, unit, run }: Props) {
  const confirm = useConfirm()
  const [done, setDone] = useState<string | null>(null)

  /**
   * @함수명: handleExport
   * @설명: 확인창 안에서 CSV를 받아 파일로 저장합니다. 내려받기 주소는 저장이 시작될 시간을 준 뒤 정리합니다.
   */
  async function handleExport(): Promise<void> {
    setDone(null)
    let count = 0
    const ok = await confirm({
      title,
      rows,
      body,
      action: 'CSV 내보내기',
      run: async () => {
        try {
          const res = await run()
          if (!res.ok) return res.reason
          const url = URL.createObjectURL(new Blob([res.csv], { type: 'text/csv;charset=utf-8' }))
          const a = document.createElement('a')
          a.href = url
          a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`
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
    if (ok) setDone(`${count}${unit} 내보냈습니다. 반출 기록이 남았습니다.`)
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleExport}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-rule text-ink-soft hover:text-ink hover:border-mark/40 transition-colors whitespace-nowrap"
      >
        <Download size={12} aria-hidden />
        CSV 내보내기
      </button>
      {done && <span role="status" className="text-[11px] text-ok">{done}</span>}
    </span>
  )
}
