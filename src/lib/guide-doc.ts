/**
 * @파일: lib/guide-doc.ts
 * @설명: 웹 사용 설명서(/guide) 원고 읽기 — ⚠️ 서버 전용(service role 키를 쓴다).
 *        guide_docs(마이그레이션 076)의 가장 최근 줄이 지금 사이트 설명서다. 관리자가 고칠 때마다 새 줄이 생긴다.
 *        공개 화면에 내보내는 HTML은 원고에서 만든 뒤 한 번 더 정제한다(관리자 글이라도 스크립트 등은 막는다).
 */
import { cache } from 'react'
import sanitizeHtml from 'sanitize-html'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseManuscript, type GuideImages, type TocItem } from '@/lib/guide-manuscript'

export type GuideDoc = {
  id: string
  manuscript: string
  images: GuideImages
  version: string
  note: string
  created_at: string
}

/** 화면에 그릴 블록 — 그림은 보관함 주소까지 붙인 모양 */
export type GuideRenderBlock =
  | { type: 'heading'; level: number; id: string | null; html: string; star: boolean }
  | { type: 'html'; html: string }
  | { type: 'figure'; title: string; images: { src: string; w: number; h: number; zoom: boolean }[]; nums: string[] }

/** 원고에서 나오는 HTML만 남긴다(marked 출력 + 안내 상자·표 감싸개) */
const GUIDE_SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'del', 's', 'code', 'pre', 'ul', 'ol', 'li', 'blockquote', 'a',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'div', 'span'],
  allowedAttributes: { div: ['class', 'role'], a: ['href', 'title'], th: ['align'], td: ['align'], ol: ['start'] },
  allowedClasses: { div: ['gd-note', 'gd-note-tip', 'gd-note-warn', 'gd-table'] },
  allowedSchemes: ['http', 'https', 'mailto'],
}

/** 보관함 그림의 공개 주소 */
export function guideImageUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/guide/${path}`
}

/**
 * @함수명: getLatestGuideDoc
 * @설명: 지금 사이트 설명서(가장 최근 원고)를 읽습니다. 한 번 그릴 때 여러 번 불러도 DB는 한 번만 읽는다.
 * @반환값: 원고 한 판(없으면 null). DB 오류는 예외 — 공개 화면은 예전 화면을 그대로 두게 된다.
 */
export const getLatestGuideDoc = cache(async (): Promise<GuideDoc | null> => {
  const { data, error } = await createAdminClient()
    .from('guide_docs')
    .select('id, manuscript, images, version, note, created_at')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`[guide] 설명서 원고를 읽지 못함: ${error.message}`)
  return (data as GuideDoc | null) ?? null
})

/**
 * @함수명: renderGuide
 * @설명: 원고를 공개 화면용 목차·블록으로 바꿉니다(HTML 정제·그림 주소 포함).
 * @매개변수: doc - 원고 한 판
 * @반환값: 판 번호·목차·블록
 */
export function renderGuide(doc: GuideDoc): { version: string; toc: TocItem[]; blocks: GuideRenderBlock[] } {
  const parsed = parseManuscript(doc.manuscript, doc.images)
  const blocks = parsed.blocks.map((b): GuideRenderBlock => {
    if (b.type === 'figure') {
      return { ...b, images: b.images.map(({ name, w, h, zoom }) => ({ src: guideImageUrl(doc.images[name].path), w, h, zoom })) }
    }
    return { ...b, html: sanitizeHtml(b.html, GUIDE_SANITIZE) }
  })
  return { version: parsed.version, toc: parsed.toc, blocks }
}
