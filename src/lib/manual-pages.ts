import 'server-only'
import { cache } from 'react'
import type { PageTree, TOCItemType } from 'fumadocs-core/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { renderRichHtml } from '@/lib/sanitize-html'
import { MANUAL_CHAPTERS, manualChapterIndex } from '@/lib/manual-chapters'

/**
 * @파일: lib/manual-pages.ts
 * @설명: 웹 사용 설명서(/docs) 쪽 읽기 — 서버 전용. 관리자 「사용 설명서」 화면이 쓰는 manual_pages 표
 *        (마이그레이션 073)에서 「보이기」 쪽만 읽어 왼쪽 목록·본문·목차·검색에 쓴다.
 *        예전에는 저장소 파일(content/docs)이었다(2026-12-15 대표님 승인으로 DB로 옮김).
 */

export interface ManualPage {
  id: string
  chapter: string
  slug: string
  title: string
  description: string
  body: string
  video_url: string | null
  order_index: number
  updated_at: string
}

const COLS = 'id, chapter, slug, title, description, body, video_url, order_index, updated_at'

/** HTML 조각 → 글자만(태그·기호 풀기, 공백 정리). 공용 richToPlainText는 번호·주소를 지워서 쓰지 않는다 */
function htmlText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 장 순서 → 쪽 순서 → 제목 순 */
export function sortManualPages<T extends { chapter: string; order_index: number; title: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    manualChapterIndex(a.chapter) - manualChapterIndex(b.chapter)
    || a.order_index - b.order_index
    || a.title.localeCompare(b.title, 'ko'))
}

/**
 * @함수명: getVisibleManualPages
 * @설명: 보이는 쪽 전부를 차례대로 읽습니다(한 요청 안에서는 한 번만 읽음).
 *        DB 오류는 던집니다 — 빈 목록으로 덮으면 잠깐의 오류가 「설명서가 빈 화면」으로 저장돼 남기 때문
 *        (오류면 Next가 저장해 둔 이전 화면을 계속 보여 준다).
 * @반환값: 보이는 쪽 목록(장·순서대로)
 */
export const getVisibleManualPages = cache(async (): Promise<ManualPage[]> => {
  const { data, error } = await createAdminClient().from('manual_pages').select(COLS).eq('is_visible', true)
  if (error) throw new Error(`[manual] 설명서 쪽 읽기 실패: ${error.message}`)
  return sortManualPages((data ?? []) as ManualPage[])
})

/** 쪽 공개 주소 */
export const manualUrl = (slug: string) => `/docs/${slug}`

/** 설명서 첫 화면 이름(왼쪽 목록 맨 위·첫 화면 제목) */
export const MANUAL_HOME_TITLE = '지니워크 사용 설명서'

/**
 * @함수명: buildManualTree
 * @설명: 왼쪽 목록을 만듭니다 — 맨 위 첫 화면, 그 아래 장마다 접는 묶음(쪽이 있는 장만).
 *        기능 장 8개 앞에는 「기능」 구분 글을 한 번 붙입니다.
 * @매개변수: pages - 보이는 쪽(장·순서대로)
 * @반환값: Fumadocs 목록 나무
 */
export function buildManualTree(pages: ManualPage[]): PageTree.Root {
  const children: PageTree.Node[] = [{ type: 'page', name: MANUAL_HOME_TITLE, url: '/docs' }]
  // ponytail: 쪽이 적을 때(20쪽 이하)는 장을 다 펼쳐 둔다 — 많아지면 접어서 장 이름만 보이게
  const open = pages.length <= 20
  let lastGroup: string | undefined
  for (const ch of MANUAL_CHAPTERS) {
    const inCh = pages.filter((p) => p.chapter === ch.key)
    if (inCh.length === 0) continue
    if (ch.group && ch.group !== lastGroup) children.push({ type: 'separator', name: ch.group })
    lastGroup = ch.group
    children.push({
      type: 'folder',
      name: ch.title,
      defaultOpen: open,
      children: inCh.map((p) => ({ type: 'page', name: p.title, url: manualUrl(p.slug) })),
    })
  }
  return { name: MANUAL_HOME_TITLE, children }
}

/**
 * @함수명: renderManualBody
 * @설명: 본문을 공개용으로 정제하고, 큰 제목·작은 제목에 자리표(id)를 붙여 오른쪽 「이 페이지」 목차를 만듭니다.
 *        자리표는 차례 번호(s1, s2…)라 검색 결과의 바로가기와 늘 같습니다.
 * @매개변수: body - 저장된 본문 HTML
 * @반환값: { html, toc }
 */
export function renderManualBody(body: string): { html: string; toc: TOCItemType[] } {
  const toc: TOCItemType[] = []
  let n = 0
  const html = renderRichHtml(body).replace(
    /<(h[23])((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/gi,
    (_m, tag: string, attrs: string, inner: string) => {
      const id = `s${++n}`
      const title = htmlText(inner)
      if (title) toc.push({ title, url: `#${id}`, depth: tag.toLowerCase() === 'h2' ? 2 : 3 })
      return `<${tag} id="${id}"${attrs.replace(/\sid="[^"]*"/i, '')}>${inner}</${tag}>`
    },
  )
  return { html, toc }
}

/**
 * @함수명: manualSearchBlocks
 * @설명: 검색용 — 공개용 본문을 문단 단위 글로 나눕니다. 제목 문단에는 자리표(id)를 함께 돌려줍니다.
 * @매개변수: html - renderManualBody가 만든 HTML
 * @반환값: [{ text, headingId? }] (제목이면 headingId가 있다)
 */
export function manualSearchBlocks(html: string): { text: string; headingId?: string }[] {
  const out: { text: string; headingId?: string }[] = []
  for (const m of html.matchAll(/<(h2|h3|p|li|td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const text = htmlText(m[3])
    if (!text) continue
    const id = /^h[23]$/i.test(m[1]) ? /\sid="([^"]+)"/.exec(m[2])?.[1] : undefined
    out.push(id ? { text, headingId: id } : { text })
  }
  return out
}
