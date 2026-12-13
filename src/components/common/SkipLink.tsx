'use client'

/**
 * @컴포넌트: SkipLink
 * @설명: 키보드 사용자를 위한 「본문 바로가기」(KRDS 필수 항목).
 *        평소에는 보이지 않고, Tab을 누르면 화면 왼쪽 위에 나타난다. 마우스·터치 사용자 화면은 바뀌지 않는다.
 *        누르면 포커스를 본문으로 옮겨, 다음 Tab이 메뉴가 아니라 본문의 첫 링크로 간다.
 *        본문을 찾는 순서:
 *          1) #main-content (대시보드·관리자처럼 직접 표시한 곳)
 *          2) #nd-page — 매뉴얼 글. 문서 틀이 왼쪽 목록까지 <main> 안에 넣어서 main으로 가면 목록부터 돈다
 *          3) <main>
 *          4) 머리말 바로 다음 요소 — 문의하기처럼 <main>이 없는 화면
 */
export default function SkipLink() {
  /**
   * @함수명: handleClick
   * @설명: 본문 요소를 찾아 포커스를 옮깁니다. 못 찾으면 브라우저 기본 동작(#main-content 이동)에 맡깁니다.
   * @매개변수: e - 링크 클릭 이벤트(키보드 Enter 포함)
   */
  function handleClick(e: React.MouseEvent<HTMLAnchorElement>) {
    const target = findMainTarget(e.currentTarget)
    if (!target) return
    e.preventDefault()
    // 원래 포커스를 받지 않는 요소라 tabindex=-1을 붙여 코드로만 포커스를 받게 한다.
    // 이때 본문 전체에 굵은 포커스 테두리가 그려지지 않도록 테두리만 끈다(원래 포커스되던 요소는 건드리지 않음).
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1')
      target.style.outline = 'none'
    }
    target.focus()
  }

  return (
    <a
      href="#main-content"
      onClick={handleClick}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:border-2 focus:border-pen focus:bg-paper focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-lg"
    >
      본문 바로가기
    </a>
  )
}

/**
 * @함수명: findMainTarget
 * @설명: 포커스를 옮길 본문 요소를 찾습니다(찾는 순서는 컴포넌트 설명 참고).
 * @매개변수: link - 눌린 「본문 바로가기」 링크(머리말 안에 있으면 그 다음 요소를 마지막 후보로 쓴다)
 * @반환값: 본문 요소, 없으면 null
 */
function findMainTarget(link: HTMLElement): HTMLElement | null {
  const byId =
    document.getElementById('main-content') ??
    document.getElementById('nd-page') ??
    document.querySelector('main')
  if (byId instanceof HTMLElement) return byId

  // 머리말 다음에서 화면에 보이는 첫 요소 — 구조화 데이터(script) 등은 건너뛴다
  let el = link.closest('header')?.nextElementSibling ?? null
  while (el) {
    if (el instanceof HTMLElement && !['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(el.tagName) && el.offsetHeight > 0) {
      return el
    }
    el = el.nextElementSibling
  }
  return null
}
