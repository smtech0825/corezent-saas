'use server'

/**
 * @파일: admin/content/manual/actions.ts
 * @설명: 관리자 「사용 설명서」 서버 기능 — 쪽 저장(추가·수정)·보임/숨김·순서·삭제(manual_pages, 마이그레이션 073).
 *        저장하면 공개 설명서(/docs) 전체를 새로 만든다(왼쪽 목록·검색이 함께 바뀌므로).
 *        실패는 예외 대신 결과값(AdminActionResult) — 화면이 한국어 사유를 그대로 보여 준다.
 */

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { sanitizeRichHtml } from '@/lib/sanitize-html'
import { youtubeId } from '@/lib/rich-html'
import { manualChapter, MANUAL_SLUG_RE } from '@/lib/manual-chapters'
import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { logAdminActivity, currentUserIdForLog, diffKeyChanges, buildChangeDetail, summarizeForLog } from '@/lib/adminActivityLog'

export interface ManualInput {
  chapter: string
  slug: string
  title: string
  description: string
  body: string
  video_url: string
  is_visible: boolean
}

/** 감사 기록 한 줄 + 공개 설명서·관리자 목록 갱신 */
async function logAndRefresh(action: string, targetId: string, detail: Record<string, unknown>) {
  const actor = await currentUserIdForLog()
  if (actor) await logAdminActivity({ adminUserId: actor, action, targetType: 'manual_page', targetId, detail })
  revalidatePath('/docs', 'layout')
  revalidatePath('/admin/content/manual')
}

/**
 * @함수명: cleanInput
 * @설명: 입력을 다듬고 검사합니다. 동영상 주소는 유튜브만 받아 표준 주소로 바꿉니다.
 * @반환값: 저장할 값 또는 화면에 보여 줄 오류 문장
 */
function cleanInput(v: ManualInput): { row: Omit<ManualInput, 'video_url'> & { video_url: string | null } } | { error: string } {
  const title = v.title.trim()
  const slug = v.slug.trim().toLowerCase()
  const description = v.description.trim()
  if (!manualChapter(v.chapter)) return { error: '장을 골라 주세요.' }
  if (!title) return { error: '제목을 넣어 주세요.' }
  if (title.length > 100) return { error: '제목은 100자까지 넣을 수 있습니다.' }
  if (description.length > 200) return { error: '한 줄 설명은 200자까지 넣을 수 있습니다.' }
  if (slug && !MANUAL_SLUG_RE.test(slug)) {
    return { error: '주소는 영어 소문자·숫자·붙임표(-)만 쓸 수 있습니다. 예: install-windows' }
  }
  let video_url: string | null = null
  if (v.video_url.trim()) {
    const id = youtubeId(v.video_url.trim())
    if (!id) return { error: '동영상 주소는 유튜브 주소만 넣을 수 있습니다. 예: https://youtu.be/영상번호' }
    video_url = `https://www.youtube.com/watch?v=${id}`
  }
  return { row: { chapter: v.chapter, slug, title, description, body: sanitizeRichHtml(v.body), video_url, is_visible: v.is_visible } }
}

/** 같은 주소가 이미 있을 때의 안내 */
const SLUG_TAKEN = '같은 주소의 쪽이 이미 있습니다. 주소를 바꿔 주세요.'

/**
 * @함수명: saveManualPage
 * @설명: 쪽을 추가(id 없음)하거나 고칩니다. 새 쪽은 그 장의 맨 뒤에 붙고, 주소를 비우면 자동으로 만듭니다.
 * @매개변수: id - 고칠 쪽(새 쪽이면 null) / v - 입력값
 * @반환값: 결과값(추가면 created에 새 id)
 */
export async function saveManualPage(id: string | null, v: ManualInput): Promise<AdminActionResult<{ id: string }>> {
  const denied = await guardAdmin()
  if (denied) return denied
  const c = cleanInput(v)
  if ('error' in c) return { status: 'failed', reason: c.error }
  const db = createAdminClient()

  if (!id) {
    const slug = c.row.slug || `${c.row.chapter}-${Math.random().toString(36).slice(2, 7)}`
    const { data: last } = await db.from('manual_pages').select('order_index').eq('chapter', c.row.chapter)
      .order('order_index', { ascending: false }).limit(1).maybeSingle()
    const { data, error } = await db.from('manual_pages')
      .insert({ ...c.row, slug, order_index: (last?.order_index ?? -1) + 1 }).select('id').single()
    if (error?.code === '23505') return { status: 'failed', reason: SLUG_TAKEN }
    if (error) return dbFailure('쪽 추가', error)
    await logAndRefresh('content.manual_create', data.id, { chapter: c.row.chapter, slug, title: c.row.title, visible: c.row.is_visible })
    return { status: 'ok', created: { id: data.id } }
  }

  if (!c.row.slug) return { status: 'failed', reason: '주소를 넣어 주세요.' }
  const { data: before } = await db.from('manual_pages').select('chapter, slug, title, description, body, video_url, is_visible').eq('id', id).maybeSingle()
  if (!before) return { status: 'failed', reason: '이 쪽을 찾지 못했습니다. 다른 화면에서 지웠을 수 있습니다. 목록으로 돌아가 다시 확인해 주세요.' }
  // 장을 옮기면 새 장의 맨 뒤로
  let order: { order_index?: number } = {}
  if (before.chapter !== c.row.chapter) {
    const { data: last } = await db.from('manual_pages').select('order_index').eq('chapter', c.row.chapter)
      .order('order_index', { ascending: false }).limit(1).maybeSingle()
    order = { order_index: (last?.order_index ?? -1) + 1 }
  }
  const { error } = await db.from('manual_pages').update({ ...c.row, ...order, updated_at: new Date().toISOString() }).eq('id', id)
  if (error?.code === '23505') return { status: 'failed', reason: SLUG_TAKEN }
  if (error) return dbFailure('쪽 저장', error)

  const str = (x: unknown) => (x == null ? '' : String(x))
  const keys = ['chapter', 'slug', 'title', 'description', 'body', 'video_url', 'is_visible'] as const
  const changes = diffKeyChanges(
    new Map(keys.map((k) => [k, str(before[k])])),
    keys.map((k) => ({ key: k, value: str(c.row[k]) })),
  )
  await logAndRefresh('content.manual_update', id, buildChangeDetail(changes.length > 0, { title: c.row.title, changes }))
  return { status: 'ok' }
}

/**
 * @함수명: toggleManualPage
 * @설명: 쪽을 사이트에 보이거나 숨깁니다.
 */
export async function toggleManualPage(id: string, visible: boolean): Promise<AdminActionResult> {
  const denied = await guardAdmin()
  if (denied) return denied
  const { error } = await createAdminClient().from('manual_pages').update({ is_visible: visible }).eq('id', id)
  if (error) return dbFailure('보임/숨김 변경', error)
  await logAndRefresh('content.manual_toggle', id, { from: !visible, to: visible })
  return { status: 'ok' }
}

/**
 * @함수명: moveManualPage
 * @설명: 같은 장 안에서 한 칸 위·아래로 옮깁니다. 장 안의 순서 번호를 0부터 다시 매깁니다(같은 번호가 섞여도 안전).
 * @매개변수: id - 옮길 쪽 / dir - 'up' | 'down'
 */
export async function moveManualPage(id: string, dir: 'up' | 'down'): Promise<AdminActionResult> {
  const denied = await guardAdmin()
  if (denied) return denied
  const db = createAdminClient()
  const { data: me } = await db.from('manual_pages').select('chapter').eq('id', id).maybeSingle()
  if (!me) return { status: 'failed', reason: '이 쪽을 찾지 못했습니다. 목록을 새로 고쳐 주세요.' }
  const { data: rows, error } = await db.from('manual_pages').select('id, title, order_index').eq('chapter', me.chapter)
    .order('order_index').order('title')
  if (error || !rows) return dbFailure('순서 변경', error)
  const i = rows.findIndex((r) => r.id === id)
  const j = dir === 'up' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= rows.length) return { status: 'ok' }
  ;[rows[i], rows[j]] = [rows[j], rows[i]]
  for (const [k, r] of rows.entries()) {
    if (r.order_index === k) continue
    const { error: e } = await db.from('manual_pages').update({ order_index: k }).eq('id', r.id)
    if (e) return dbFailure('순서 변경', e)
  }
  await logAndRefresh('content.manual_reorder', id, { title: rows[j].title, dir })
  return { status: 'ok' }
}

/**
 * @함수명: deleteManualPage
 * @설명: 쪽을 지웁니다(되돌릴 수 없음 — 기록에는 제목·주소와 본문 앞부분만 남는다).
 */
export async function deleteManualPage(id: string): Promise<AdminActionResult> {
  const denied = await guardAdmin()
  if (denied) return denied
  const db = createAdminClient()
  const { data: before } = await db.from('manual_pages').select('chapter, slug, title, body').eq('id', id).maybeSingle()
  const { error } = await db.from('manual_pages').delete().eq('id', id)
  if (error) return dbFailure('쪽 삭제', error)
  await logAndRefresh('content.manual_delete', id, {
    deleted: before ? { chapter: before.chapter, slug: before.slug, title: before.title, body: summarizeForLog(before.body) } : null,
  })
  return { status: 'ok' }
}
