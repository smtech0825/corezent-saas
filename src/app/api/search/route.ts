/**
 * @파일: app/api/search/route.ts
 * @설명: 사용 설명서 검색 API — 단순 부분일치(substring) 방식.
 *        Orama 기본 토크나이저는 한국어(교착어)를 어절 단위로만 색인해 부분만 입력한 검색이 비어 나온다.
 *        쪽 수가 많지 않아 제목·설명·문단을 부분일치로 훑는 방식이 한국어에 더 정확하다.
 *        대상은 관리자 「사용 설명서」의 보이는 쪽(manual_pages) — 숨긴 쪽은 찾지 않는다(2026-12-15 DB로 옮김).
 *        응답은 Fumadocs 기본 검색 UI가 기대하는 SortedResult[] 형식 그대로(빈 검색어는 'empty').
 */
import { NextResponse } from 'next/server'
import type { SortedResult } from 'fumadocs-core/search'
import { getVisibleManualPages, renderManualBody, manualSearchBlocks, manualUrl } from '@/lib/manual-pages'

/**
 * @함수명: GET
 * @설명: query를 제목·설명·문단에서 부분일치로 찾아 SortedResult 목록으로 응답한다.
 * @매개변수: request - 검색어(query)를 담은 요청
 * @반환값: SortedResult[] (매칭 없음=빈 배열, 빈 검색어='empty', 읽기 실패=500)
 */
export async function GET(request: Request): Promise<Response> {
  const query = (new URL(request.url).searchParams.get('query') ?? '').trim()
  if (!query) return NextResponse.json('empty')

  let pages
  try {
    pages = await getVisibleManualPages()
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    return NextResponse.json([], { status: 500 })
  }

  const q = query.toLowerCase()
  const results: SortedResult[] = []

  for (const page of pages) {
    const url = manualUrl(page.slug)
    const sub: SortedResult[] = []
    let n = 0
    let lastHeading: string | undefined

    for (const b of manualSearchBlocks(renderManualBody(page.body).html)) {
      if (b.headingId) lastHeading = b.headingId
      if (!b.text.toLowerCase().includes(q)) continue
      sub.push(b.headingId
        ? { id: `${url}-h${n++}`, url: `${url}#${b.headingId}`, type: 'heading', content: b.text }
        : { id: `${url}-t${n++}`, url: lastHeading ? `${url}#${lastHeading}` : url, type: 'text', content: b.text })
    }

    const pageMatched = page.title.toLowerCase().includes(q) || page.description.toLowerCase().includes(q)
    // 쪽 자체가 맞았거나 문단이 맞았으면, 쪽 제목(page)과 문단 결과를 함께 넣는다
    if (pageMatched || sub.length > 0) {
      results.push({ id: url, url, type: 'page', content: page.title })
      results.push(...sub)
    }
  }

  return NextResponse.json(results)
}
