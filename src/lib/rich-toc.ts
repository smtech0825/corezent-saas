/**
 * 리치 본문 목차 — 큰 제목(h2)에 순번 id를 달고 목차 목록을 만든다.
 * 저장된 본문(DB)은 바꾸지 않는다. 화면에 내보낼 때만 붙인다(2026-12-14 수정계획 2-1).
 * 서버·클라이언트 어디서 불러도 되는 순수 함수(비밀값 없음).
 */

import { richToPlainText } from '@/lib/rich-html'

/** 목차 한 줄 — 이동할 id와 보일 글자 */
export interface TocItem {
  id: string
  label: string
}

/**
 * @함수명: addHeadingIds
 * @설명: 정제된 HTML의 h2마다 `${prefix}-순번` id를 달고, 목차용 목록을 함께 돌려줍니다.
 *        이미 id가 있으면 그 id를 그대로 씁니다. 글자가 없는 제목은 목차에서 뺍니다.
 *        목차 글자는 앞쪽 그림 문자(이모지 등)를 떼어 냅니다.
 * @매개변수: html - renderRichHtml을 거친 HTML / prefix - id 앞말
 * @반환값: { html: id를 단 HTML, headings: 목차 목록 }
 */
export function addHeadingIds(html: string, prefix: string): { html: string; headings: TocItem[] } {
  const headings: TocItem[] = []
  let n = 0
  const out = html.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/gi, (whole, attrs: string, inner: string) => {
    const label = richToPlainText(inner).trim().replace(/^[^\p{L}\p{N}"'(“‘「]+/u, '')
    if (!label) return whole
    const existing = /\bid\s*=\s*"([^"]+)"/i.exec(attrs)?.[1]
    const id = existing ?? `${prefix}-${++n}`
    headings.push({ id, label })
    return existing ? whole : `<h2 id="${id}"${attrs}>${inner}</h2>`
  })
  return { html: out, headings }
}
