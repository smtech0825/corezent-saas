/**
 * @파일: app/api/admin/guide/manuscript/route.ts
 * @설명: 관리자 「사용 설명서」 — 지금 사이트 설명서 원고를 .md 파일로 내려받는다(관리자에서 고친 내용 포함).
 *        그림은 들어 있지 않다(다시 올릴 때 그림을 안 고르면 지금 그림을 이름으로 그대로 쓴다).
 */
import { requireAdmin } from '@/lib/require-admin'
import { getLatestGuideDoc } from '@/lib/guide-doc'

export const dynamic = 'force-dynamic'

/** GET — 원고 파일 내려받기(관리자만) */
export async function GET() {
  const gate = await requireAdmin()
  if (!gate.ok) return gate.response
  try {
    const doc = await getLatestGuideDoc()
    if (!doc) return new Response('원고가 아직 없습니다.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    return new Response(doc.manuscript, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="manuscript.md"; filename*=UTF-8''${encodeURIComponent('사용설명서_원고.md')}`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[guide] 원고 내려받기 실패:', err)
    return new Response('원고를 읽지 못했습니다. 잠시 후 다시 시도해 주세요.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
}
