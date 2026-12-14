'use client'

/**
 * @컴포넌트: ActiveFilters (+ replaceQuery)
 * @설명: 목록 위 「걸린 조건」 줄 — 지금 걸린 조건을 칩으로 보이고, ✕로 하나씩·「모두 지우기」로 한 번에 푼다.
 *        조건이 하나도 없으면 아무것도 그리지 않는다. 2026-12-14 수정계획 5-13(주문·구매 기록 목록).
 */

import { X } from 'lucide-react'

/** 칩 한 개 — 보이는 글자와 그 조건만 푸는 동작 */
export interface FilterChip {
  label: string
  onClear: () => void
}

/**
 * @함수명: replaceQuery
 * @설명: 화면 주소의 조건 값을 바꿉니다(새로 고침·뒤로 가기에도 조건이 남게). 빈 값은 주소에서 뺍니다.
 *        브라우저 기록을 새로 쌓지 않고(replace), 서버에서 목록을 다시 읽지도 않습니다.
 *        ★ 검색어처럼 손님 이메일이 들어갈 수 있는 값은 넘기지 않는다(주소는 방문 기록·서버 기록에 남는다).
 * @매개변수: params - 주소에 둘 키와 값
 * @반환값: 없음
 */
export function replaceQuery(params: Record<string, string>) {
  const url = new URL(window.location.href)
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  const next = url.pathname + url.search
  if (next !== window.location.pathname + window.location.search) window.history.replaceState(null, '', next)
}

interface Props {
  chips: FilterChip[]
  /** 조건에 맞는 건수 */
  count: number
  onClearAll: () => void
}

/** 걸린 조건 줄 */
export default function ActiveFilters({ chips, count, onClearAll }: Props) {
  if (chips.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-ink-soft">조건</span>
      {chips.map((chip) => (
        <span key={chip.label} className="inline-flex items-center gap-1 rounded-full border border-mark/30 bg-mark/5 pl-3 pr-1 py-0.5 text-ink">
          {chip.label}
          <button
            type="button"
            onClick={chip.onClear}
            aria-label={`${chip.label} 조건 풀기`}
            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-ink-soft hover:text-ink hover:bg-ink/5"
          >
            <X size={12} />
          </button>
        </span>
      ))}
      <button type="button" onClick={onClearAll} className="text-ink-soft underline underline-offset-2 hover:text-ink">
        모두 지우기
      </button>
      <span className="text-ink-soft tabular-nums">· {count}건</span>
    </div>
  )
}
