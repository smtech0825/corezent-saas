'use server'

/**
 * @파일: admin/content/guide/actions.ts
 * @설명: 관리자 「사용 설명서」 서버 기능 — 원고 통째로 올리기(publishGuide)·절 하나 고치기(saveGuideSection).
 *        어느 쪽이든 원고 전체를 다시 검사한 뒤 guide_docs(076)에 새 줄로 넣는다(예전 줄은 되살리기용으로 남긴다).
 *        그림은 브라우저가 guide 보관함에 먼저 올리고, 여기에는 그림 정보(경로·크기·지문)만 온다(함수 본문 4.5MB 한도).
 *        실패는 예외 대신 결과값(AdminActionResult) — 화면이 한국어 사유를 그대로 보여 준다.
 */

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { logAdminActivity, currentUserIdForLog } from '@/lib/adminActivityLog'
import {
  parseManuscript, splitSections, joinSections, sectionTitle, normalizeManuscript, webName,
  GuideError, GUIDE_IMAGE_NAME_RE, type GuideImages, type ParsedGuide,
} from '@/lib/guide-manuscript'

/** 원고 글자 수 한도(지금 원고 약 4만 자) */
const MAX_MANUSCRIPT = 1_000_000

/** 그사이 다른 곳에서 설명서가 바뀐 경우 */
const STALE = '그사이 설명서가 다른 곳에서 바뀌었습니다. 이 화면을 새로고침한 뒤 다시 해 주세요(지금 고친 글은 따로 복사해 두세요).'

/**
 * @함수명: checkImages
 * @설명: 브라우저가 보낸 그림 정보 모양을 검사합니다(경로는 「숫자/주소용 이름.png」만).
 * @반환값: 문제가 있으면 한국어 문장, 없으면 null
 */
function checkImages(images: GuideImages): string | null {
  if (!images || typeof images !== 'object') return '그림 정보가 비어 있습니다.'
  for (const [name, img] of Object.entries(images)) {
    if (!GUIDE_IMAGE_NAME_RE.test(name)) return `그림 이름 모양이 다릅니다 : ${name}`
    const [stamp, file, ...rest] = String(img?.path ?? '').split('/')
    const okSize = (n: unknown) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 20000
    if (rest.length || !/^\d{10,16}$/.test(stamp) || file !== webName(name) || !okSize(img.w) || !okSize(img.h) || !/^[0-9a-f]{64}$/.test(img.sha)) {
      return `그림 정보가 맞지 않습니다 : ${name}`
    }
  }
  return null
}

/** 지금 사이트 설명서(가장 최근 줄) */
async function latestDoc() {
  return createAdminClient()
    .from('guide_docs')
    .select('id, manuscript, images')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
}

/**
 * @함수명: saveDoc
 * @설명: 원고 전체를 검사하고 새 줄로 넣은 뒤 공개 설명서를 새로 그리게 합니다. 원고가 부르지 않는 그림 정보는 뺀다.
 * @매개변수: manuscript - 원고 전체 / images - 그림 정보 / note - 기록용 설명 / action - 감사 기록 동작 이름
 */
async function saveDoc(
  manuscript: string,
  images: GuideImages,
  note: string,
  action: string,
): Promise<AdminActionResult<{ id: string }>> {
  let parsed: ParsedGuide
  try {
    parsed = parseManuscript(manuscript, images)
  } catch (err) {
    if (err instanceof GuideError) return { status: 'failed', reason: `저장하지 않았습니다 — ${err.message}` }
    throw err
  }
  const used = Object.fromEntries(parsed.used.map((n) => [n, images[n]]))
  const actor = await currentUserIdForLog()
  const { data, error } = await createAdminClient()
    .from('guide_docs')
    .insert({ manuscript, images: used, version: parsed.version, note, created_by: actor })
    .select('id')
    .single()
  if (error || !data) return dbFailure('사용 설명서 저장', error)

  if (actor) {
    await logAdminActivity({
      adminUserId: actor, action, targetType: 'guide_doc', targetId: data.id,
      detail: { note, version: parsed.version, images: parsed.used.length, length: manuscript.length },
    })
  }
  revalidatePath('/guide')
  revalidatePath('/admin/content/guide', 'layout')
  return { status: 'ok', created: { id: data.id } }
}

/**
 * @함수명: publishGuide
 * @설명: 원고를 통째로 올려 사이트 설명서 전체를 바꿉니다.
 * @매개변수: baseId - 화면을 열 때의 설명서 줄 id(그사이 바뀌었으면 멈춘다) / manuscript - 원고 전체
 *           / images - 원고가 부르는 그림 정보(새로 올린 것 + 그대로 쓰는 것)
 */
export async function publishGuide(
  baseId: string | null,
  manuscript: string,
  images: GuideImages,
): Promise<AdminActionResult<{ id: string }>> {
  const denied = await guardAdmin()
  if (denied) return denied
  if (typeof manuscript !== 'string' || !manuscript.trim()) return { status: 'failed', reason: '원고가 비어 있습니다.' }
  if (manuscript.length > MAX_MANUSCRIPT) return { status: 'failed', reason: '원고가 너무 깁니다(100만 자 이하).' }
  const bad = checkImages(images)
  if (bad) return { status: 'failed', reason: bad }

  const { data: cur, error } = await latestDoc()
  if (error) return dbFailure('사용 설명서 확인', error)
  if ((cur?.id ?? null) !== baseId) return { status: 'failed', reason: STALE }

  return saveDoc(normalizeManuscript(manuscript), images, '원고 올리기', 'content.guide_publish')
}

/**
 * @함수명: saveGuideSection
 * @설명: 원고의 장·절 조각 하나를 고칩니다. 나머지 원고는 그대로 두고 그 조각만 바꾼다.
 * @매개변수: baseId - 화면을 열 때의 설명서 줄 id / index - 조각 순서 / original - 열 때의 조각 글(그사이 바뀌었으면 멈춘다)
 *           / text - 고친 글 / newImages - 이 화면에서 새로 올리거나 바꾼 그림 정보
 */
export async function saveGuideSection(
  baseId: string,
  index: number,
  original: string,
  text: string,
  newImages: GuideImages,
): Promise<AdminActionResult<{ id: string }>> {
  const denied = await guardAdmin()
  if (denied) return denied
  if (typeof text !== 'string' || text.length > MAX_MANUSCRIPT) return { status: 'failed', reason: '글이 너무 깁니다.' }
  const bad = checkImages(newImages)
  if (bad) return { status: 'failed', reason: bad }

  const { data: cur, error } = await latestDoc()
  if (error) return dbFailure('사용 설명서 확인', error)
  // ponytail: 확인과 넣기 사이가 한 묶음은 아니다 — 관리자 두 명이 같은 순간에 저장할 일은 없다고 보고 둔다
  if (!cur || cur.id !== baseId) return { status: 'failed', reason: STALE }
  const sections = splitSections(cur.manuscript)
  if (!Number.isInteger(index) || sections[index] !== normalizeManuscript(original)) return { status: 'failed', reason: STALE }

  sections[index] = normalizeManuscript(text)
  const images = { ...(cur.images as GuideImages), ...newImages }
  return saveDoc(joinSections(sections), images, `「${sectionTitle(original)}」 고침`, 'content.guide_section')
}
