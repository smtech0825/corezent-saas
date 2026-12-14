/**
 * @파일: admin/content/partners/page.tsx
 * @설명: 도입 기관 관리 — 기관 도입 화면(/public-sector)의 「도입 기관」 칸에 보일 기관 목록.
 *        저장소는 예전부터 있던 front_partners 표(이름·홈페이지 주소·순서·보임). 로고 칸은 쓰지 않는다.
 *        「보임」 기관이 한 곳도 없으면 공개 화면에 칸 자체가 안 나온다. 추가한 순서대로 나온다.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import PageContainer from '@/components/common/PageContainer'
import SaveAndViewButton from '@/app/admin/content/_components/SaveAndViewButton'
import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { logAdminActivity, currentUserIdForLog } from '@/lib/adminActivityLog'
import { requireAdminPage } from '@/lib/require-admin'
import PartnersManager, { type OrgRow } from './PartnersManager'

export const dynamic = 'force-dynamic'

export const metadata = { title: '도입 기관' }

const COLS = 'id, name, url, is_visible, order_index'

/**
 * @함수명: cleanUrl
 * @설명: 홈페이지 주소를 검사합니다. 비우면 null, http(s)가 아니면 오류 문장(공개 화면에 링크로 나가므로 엄격히).
 */
function cleanUrl(raw: string): { url: string | null } | { error: string } {
  const v = raw.trim()
  if (!v) return { url: null }
  try {
    const u = new URL(v)
    if (u.protocol === 'https:' || u.protocol === 'http:') return { url: v }
  } catch { /* 아래 오류로 */ }
  return { error: '홈페이지 주소는 https:// 로 시작하는 전체 주소로 넣어 주세요.' }
}

/** 감사 기록 한 줄 + 공개 화면 갱신 */
async function logAndRefresh(action: string, targetId: string, detail: Record<string, unknown>) {
  const actor = await currentUserIdForLog()
  if (actor) await logAdminActivity({ adminUserId: actor, action, targetType: 'front_partner', targetId, detail })
  revalidatePath('/admin/content/partners')
  revalidatePath('/public-sector')
}

async function createOrg(name: string, rawUrl: string): Promise<AdminActionResult<OrgRow>> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const n = name.trim()
  if (!n) return { status: 'failed', reason: '기관 이름을 넣어 주세요.' }
  const u = cleanUrl(rawUrl)
  if ('error' in u) return { status: 'failed', reason: u.error }
  const db = createAdminClient()
  const { data: last } = await db.from('front_partners').select('order_index').order('order_index', { ascending: false }).limit(1).maybeSingle()
  const { data, error } = await db.from('front_partners')
    .insert({ name: n, url: u.url, is_visible: true, order_index: (last?.order_index ?? -1) + 1 })
    .select(COLS).single()
  if (error) return dbFailure('도입 기관 추가', error)
  await logAndRefresh('content.partner_create', data.id, { name: n, url: u.url })
  return { status: 'ok', created: data as OrgRow }
}

async function updateOrg(id: string, name: string, rawUrl: string): Promise<AdminActionResult> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const n = name.trim()
  if (!n) return { status: 'failed', reason: '기관 이름을 넣어 주세요.' }
  const u = cleanUrl(rawUrl)
  if ('error' in u) return { status: 'failed', reason: u.error }
  const db = createAdminClient()
  const { data: before } = await db.from('front_partners').select('name, url').eq('id', id).maybeSingle()
  const { error } = await db.from('front_partners').update({ name: n, url: u.url }).eq('id', id)
  if (error) return dbFailure('도입 기관 수정', error)
  await logAndRefresh('content.partner_update', id, { from: before ?? null, to: { name: n, url: u.url } })
  return { status: 'ok' }
}

async function deleteOrg(id: string): Promise<AdminActionResult> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const db = createAdminClient()
  const { data: before } = await db.from('front_partners').select('name').eq('id', id).maybeSingle()
  const { error } = await db.from('front_partners').delete().eq('id', id)
  if (error) return dbFailure('도입 기관 삭제', error)
  await logAndRefresh('content.partner_delete', id, { name: before?.name ?? null })
  return { status: 'ok' }
}

async function toggleOrg(id: string, visible: boolean): Promise<AdminActionResult> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const { error } = await createAdminClient().from('front_partners').update({ is_visible: visible }).eq('id', id)
  if (error) return dbFailure('보임/숨김 변경', error)
  await logAndRefresh('content.partner_toggle', id, { from: !visible, to: visible })
  return { status: 'ok' }
}

export default async function PartnersPage() {
  await requireAdminPage()
  const { data } = await createAdminClient().from('front_partners').select(COLS).order('order_index')

  return (
    <PageContainer variant="admin-form" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif text-ink">도입 기관</h1>
          <p className="text-sm text-ink-soft mt-1">
            기관 도입 화면의 「도입 기관」 칸에 보일 기관을 넣습니다. 공개를 허락받은 기관만 넣어 주세요.
          </p>
          <p className="text-sm text-ink-soft mt-1">「보임」인 기관이 한 곳도 없으면 그 칸은 화면에 나오지 않습니다.</p>
        </div>
        {/* 항목별 저장이 즉시 반영되는 화면 — 저장할 폼이 없어 바로 새 탭으로 연다 */}
        <SaveAndViewButton url="/public-sector" />
      </div>

      <PartnersManager orgs={(data ?? []) as OrgRow[]} onCreate={createOrg} onUpdate={updateOrg} onDelete={deleteOrg} onToggle={toggleOrg} />
    </PageContainer>
  )
}
