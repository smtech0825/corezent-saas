/**
 * @파일: admin/content/partners/page.tsx
 * @설명: 도입 기관·사례 관리 — 기관 도입 화면(/public-sector)에 보일 두 가지.
 *        ① 도입 기관: 예전부터 있던 front_partners 표(이름·홈페이지 주소·순서·보임). 로고 칸은 쓰지 않는다.
 *        ② 실제 도입 사례: front_org_cases 표(마이그레이션 071 — 기관·업무·어떻게 썼나·달라진 점).
 *        둘 다 「보임」이 하나도 없으면 공개 화면은 예전 그대로다. 추가한 순서대로 나온다.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import PageContainer from '@/components/common/PageContainer'
import SaveAndViewButton from '@/app/admin/content/_components/SaveAndViewButton'
import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { logAdminActivity, currentUserIdForLog } from '@/lib/adminActivityLog'
import { requireAdminPage } from '@/lib/require-admin'
import PartnersManager, { type OrgRow } from './PartnersManager'
import CasesManager, { type CaseRow, type CaseInput } from './CasesManager'

export const dynamic = 'force-dynamic'

export const metadata = { title: '도입 기관·사례' }

const COLS = 'id, name, url, is_visible, order_index'
const CASE_COLS = 'id, org_name, title, body, result, is_visible, order_index'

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
async function logAndRefresh(action: string, targetId: string, detail: Record<string, unknown>, targetType = 'front_partner') {
  const actor = await currentUserIdForLog()
  if (actor) await logAdminActivity({ adminUserId: actor, action, targetType, targetId, detail })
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

// ─── 실제 도입 사례 ───────────────────────────────────────────────────────────

/**
 * @함수명: cleanCase
 * @설명: 사례 입력을 다듬습니다. 기관 이름·업무·어떻게 썼나는 필수, 달라진 점은 비우면 null.
 */
function cleanCase(v: CaseInput): { row: Omit<CaseRow, 'id' | 'is_visible' | 'order_index'> } | { error: string } {
  const row = { org_name: v.org_name.trim(), title: v.title.trim(), body: v.body.trim(), result: v.result.trim() || null }
  if (!row.org_name || !row.title || !row.body) return { error: '기관 이름 · 업무 · 어떻게 썼나를 모두 넣어 주세요.' }
  return { row }
}

async function createCase(v: CaseInput): Promise<AdminActionResult<CaseRow>> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const c = cleanCase(v)
  if ('error' in c) return { status: 'failed', reason: c.error }
  const db = createAdminClient()
  const { data: last } = await db.from('front_org_cases').select('order_index').order('order_index', { ascending: false }).limit(1).maybeSingle()
  const { data, error } = await db.from('front_org_cases')
    .insert({ ...c.row, is_visible: true, order_index: (last?.order_index ?? -1) + 1 })
    .select(CASE_COLS).single()
  if (error) return dbFailure('사례 추가', error)
  await logAndRefresh('content.org_case_create', data.id, { org_name: c.row.org_name, title: c.row.title }, 'front_org_case')
  return { status: 'ok', created: data as CaseRow }
}

async function updateCase(id: string, v: CaseInput): Promise<AdminActionResult> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const c = cleanCase(v)
  if ('error' in c) return { status: 'failed', reason: c.error }
  const db = createAdminClient()
  const { data: before } = await db.from('front_org_cases').select('org_name, title').eq('id', id).maybeSingle()
  const { error } = await db.from('front_org_cases').update(c.row).eq('id', id)
  if (error) return dbFailure('사례 수정', error)
  await logAndRefresh('content.org_case_update', id, { from: before ?? null, to: { org_name: c.row.org_name, title: c.row.title } }, 'front_org_case')
  return { status: 'ok' }
}

async function deleteCase(id: string): Promise<AdminActionResult> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const db = createAdminClient()
  const { data: before } = await db.from('front_org_cases').select('org_name, title').eq('id', id).maybeSingle()
  const { error } = await db.from('front_org_cases').delete().eq('id', id)
  if (error) return dbFailure('사례 삭제', error)
  await logAndRefresh('content.org_case_delete', id, { deleted: before ?? null }, 'front_org_case')
  return { status: 'ok' }
}

async function toggleCase(id: string, visible: boolean): Promise<AdminActionResult> {
  'use server'
  const denied = await guardAdmin()
  if (denied) return denied
  const { error } = await createAdminClient().from('front_org_cases').update({ is_visible: visible }).eq('id', id)
  if (error) return dbFailure('보임/숨김 변경', error)
  await logAndRefresh('content.org_case_toggle', id, { from: !visible, to: visible }, 'front_org_case')
  return { status: 'ok' }
}

export default async function PartnersPage() {
  await requireAdminPage()
  const db = createAdminClient()
  const [{ data }, { data: cases }] = await Promise.all([
    db.from('front_partners').select(COLS).order('order_index'),
    db.from('front_org_cases').select(CASE_COLS).order('order_index'),
  ])

  return (
    <PageContainer variant="admin-form" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif text-ink">도입 기관·사례</h1>
          <p className="text-sm text-ink-soft mt-1">
            기관 도입 화면에 보일 기관과 사례를 넣습니다. 공개를 허락받은 것만 넣어 주세요.
          </p>
        </div>
        {/* 항목별 저장이 즉시 반영되는 화면 — 저장할 폼이 없어 바로 새 탭으로 연다 */}
        <SaveAndViewButton url="/public-sector" />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">도입 기관</h2>
        <p className="text-sm text-ink-soft">「보임」인 기관이 한 곳도 없으면 「도입 기관」 칸은 화면에 나오지 않습니다.</p>
        <PartnersManager orgs={(data ?? []) as OrgRow[]} onCreate={createOrg} onUpdate={updateOrg} onDelete={deleteOrg} onToggle={toggleOrg} />
      </section>

      <section className="space-y-3 pt-6 border-t border-rule">
        <h2 className="text-lg font-bold text-ink">도입 사례</h2>
        <p className="text-sm text-ink-soft">「보임」 사례가 있으면 기관 도입 화면 「활용 사례」 맨 위에 실제 사례로 나옵니다.</p>
        <CasesManager cases={(cases ?? []) as CaseRow[]} onCreate={createCase} onUpdate={updateCase} onDelete={deleteCase} onToggle={toggleCase} />
      </section>
    </PageContainer>
  )
}
