/**
 * @컴포넌트: SettingsToc
 * @설명: 설정 화면 위쪽에 고정되는 구역 목차 — 누르면 그 구역으로 가고, 저장 안 한 구역에는 점이 찍힌다.
 *        점의 기준은 구역 카드의 「저장 안 됨」 표시와 같은 판정(sectionDirty)을 부모가 넘겨준다.
 *        2026-12-14 수정계획 5-9. 휴대폰에서는 한 줄 가로 스크롤(고정 영역이 커지지 않게).
 */

export interface TocItem {
  /** 구역 카드의 id(앞에 #) */
  id: string
  title: string
  dirty: boolean
}

/** 구역 목차 — 관리자 상단 헤더(h-16) 바로 아래에 붙는다 */
export default function SettingsToc({ items }: { items: TocItem[] }) {
  const dirtyCount = items.filter((it) => it.dirty).length
  return (
    <nav aria-label="설정 구역" className="sticky top-16 z-5 -mx-1 px-1 py-2 bg-paper border-b border-rule">
      <ul className="flex gap-1 overflow-x-auto whitespace-nowrap">
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-ink-soft hover:text-ink hover:bg-ink/5 transition-colors"
            >
              {it.title}
              {it.dirty && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-caution" aria-hidden="true" />
                  <span className="sr-only">(저장 안 됨)</span>
                </>
              )}
            </a>
          </li>
        ))}
      </ul>
      {/* 화면 읽기 프로그램용 — 저장 안 한 구역 수가 바뀌면 알린다 */}
      <p className="sr-only" aria-live="polite">{dirtyCount > 0 ? `저장 안 된 구역 ${dirtyCount}곳` : ''}</p>
    </nav>
  )
}
