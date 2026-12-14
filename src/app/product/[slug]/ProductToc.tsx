/**
 * @컴포넌트: ProductToc
 * @설명: 휴대폰 상품 상세에서 본문 위에 접어 두는 「이 페이지 목차」(2026-12-14 수정계획 2-1).
 *        누르면 큰 제목 목록이 펼쳐지고, 제목을 누르면 그 자리로 이동한다.
 *        PC(lg 이상)에서는 보이지 않는다. 브라우저 기본 <details>라 스크립트가 없다.
 */

import type { TocItem } from '@/lib/rich-toc'

/**
 * @함수명: ProductToc
 * @설명: 목차 항목이 2개 이상일 때만 접힌 목차를 그립니다.
 * @매개변수: items - 이동할 id와 제목 글자 목록
 * @반환값: 목차 노드 또는 null
 */
export default function ProductToc({ items }: { items: TocItem[] }) {
  if (items.length < 2) return null
  return (
    <details className="group lg:hidden rounded-lg border border-rule bg-paper-raised">
      <summary className="flex items-center justify-between gap-3 min-h-11 px-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-sm font-semibold text-ink">
        이 페이지 목차
        <span className="text-xs font-normal text-ink-faint">
          {items.length}개 · <span className="group-open:hidden">펼치기</span>
          <span className="hidden group-open:inline">접기</span>
        </span>
      </summary>
      <ul className="px-4 pb-3 divide-y divide-rule/60">
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`} className="block py-2 text-sm text-ink-soft hover:text-ink">
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}
