/**
 * @파일: admin/gw-orgs/page.tsx
 * @설명: 기관 라이선스 — 지니워크 라이선스 DB의 gw_org_licenses 표를 그대로 보여 주는 목록.
 *        표의 칸 22개를 빠짐없이, 표에 있는 순서대로 보여 준다. 그 키가 앱 인증에 실제로 쓰는
 *        값(license_keys의 PC 수·만료·사용 여부)을 옆에 함께 붙인다 — 두 값이 어긋나면 눈에 띄게.
 *        검색·필터·쪽 나누기는 작업 기록 화면과 같은 서버 방식.
 *        이 화면은 읽기만 한다 — 추가는 /admin/gw-orgs/new, 수정은 줄을 눌러 상세에서.
 */

import Link from 'next/link'
import { requireAdminOrThrow } from '@/lib/require-admin'
import { parsePageParam } from '@/lib/validate'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import Pagination from '@/components/common/Pagination'
import { FilterPills, makeListHref, firstParam as first } from '@/app/admin/_components/ListFilterParts'
import { gwClient, GW_ENV_MISSING } from '@/app/admin/gw-keys/_lib/gwDb'
import { keyState, kstDateTime, kstEndOfDayIso, KEY_STATE_VIEW } from '@/app/admin/gw-keys/_lib/keyRules'
import { BTN_PRIMARY, BTN_SECONDARY } from '@/app/admin/gw-keys/_lib/formUi'
import { searchOrgs } from '@/app/admin/gw-keys/search-actions'
import { ORG_COLUMNS, ORG_COLUMN_LABEL, ORG_STATUS_OPTIONS, type OrgRow, type OrgColumn } from './_lib/orgRow'

export const dynamic = 'force-dynamic'
export const metadata = { title: '기관 라이선스' }

const PAGE_SIZE = 30
const BASE_PATH = '/admin/gw-orgs'

const STATUS_OPTIONS = [{ value: '', label: '전체' }, ...ORG_STATUS_OPTIONS.map((o) => ({ value: o.value as string, label: o.value as string }))]

type KeyPart = { id: number; tier: string | null; expires_at: string | null; is_active: boolean }
type ListRow = OrgRow & { license_keys: KeyPart | KeyPart[] | null }

const TH = 'text-left px-3 py-2.5 text-xs text-ink-faint font-medium whitespace-nowrap'
const TD = 'px-3 py-2.5 whitespace-nowrap text-ink-soft'

/** 칸 값 표시 — 시각은 한국 시간, 금액은 쉼표, 빈 값은 줄표 */
function cell(col: OrgColumn, row: OrgRow): string {
  const val = row[col]
  if (val === null || val === undefined || val === '') return '—'
  if (col === 'issued_at' || col === 'updated_at') return kstDateTime(String(val))
  if (col === 'base_package_krw' || col === 'extra_package_krw') return Number(val).toLocaleString('ko-KR')
  return String(val)
}

/** 기관 라이선스 목록 화면 — 주소의 검색·필터·쪽 번호로 서버에서 읽어 그린다 */
export default async function GwOrgsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOrThrow()

  const sp = await searchParams
  const page = parsePageParam(sp.page)
  const status = STATUS_OPTIONS.some((o) => o.value === first(sp.status)) ? first(sp.status) : ''
  // 주소·입력칸에는 입력한 글자 그대로(q), DB에는 이스케이프한 값(like) — 개인 라이선스 목록과 같은 규칙
  const q = first(sp.q).trim().slice(0, 80)
  const like = q.replace(/[,()*"]/g, ' ').replace(/[\\%_]/g, (m) => `\\${m}`).trim()

  const params = { status, q, page: String(page) }
  const makeHref = (patch: Record<string, string>) => makeListHref(BASE_PATH, params, patch)

  const gw = gwClient()
  let rows: ListRow[] = []
  let total = 0
  let failed = !gw
  const offset = (page - 1) * PAGE_SIZE

  if (gw) {
    let query = gw
      .from('gw_org_licenses')
      .select('*, license_keys(id, tier, expires_at, is_active)', { count: 'exact' })
      .order('issued_at', { ascending: false })
    if (status) query = query.eq('status', status)
    if (like) {
      query = query.or(
        `org_name.ilike.%${like}%,license_key.ilike.%${like}%,contact_email.ilike.%${like}%,contact_name.ilike.%${like}%,biz_reg_no.ilike.%${like}%`,
      )
    }
    const { data, error, count } = await query.range(offset, offset + PAGE_SIZE - 1)
    if (error) {
      console.error('[gw-orgs] 목록 조회 실패:', error.message)
      failed = true
    } else {
      rows = (data ?? []) as unknown as ListRow[]
      total = count ?? 0
    }
  }

  const hasFilter = Boolean(status || q)
  const now = new Date()
  // license_key는 맨 앞 칸으로 따로 그린다(상세로 가는 링크)
  const restColumns = ORG_COLUMNS.filter((c) => c !== 'license_key')

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink font-serif">기관 라이선스</h1>
          <p className="text-sm text-ink-soft mt-1">
            지니워크 라이선스 DB의 <span className="font-mono text-xs">gw_org_licenses</span> 표입니다. 줄을 누르면 계약·크레딧을 수정하거나 충전할 수 있습니다.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/org-license" className={BTN_SECONDARY}>기관 1곳 발급 (SQL 포함)</Link>
          <Link href={`${BASE_PATH}/new`} className={BTN_PRIMARY}>여러 기관 발급</Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <FilterPills basePath={BASE_PATH} label="상태" options={STATUS_OPTIONS} current={status} paramKey="status" params={params} />
        {/* 검색어는 주소가 아니라 요청 본문으로 보낸다 — 키 전체를 넣으면 상세 화면으로 바로 간다 */}
        <form action={searchOrgs} className="flex items-center gap-1.5">
          {status && <input type="hidden" name="status" value={status} />}
          <input type="search" name="q" defaultValue={q} placeholder="기관명·키·담당자·사업자번호" aria-label="기관 라이선스 검색"
            className="w-56 bg-paper border border-rule rounded-full px-3 py-1 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark" />
          <button type="submit"
            className="px-2.5 py-1 rounded-full text-xs border border-rule text-ink-soft hover:text-ink hover:border-mark/40 transition-colors cursor-pointer">
            찾기
          </button>
        </form>
      </div>

      {failed ? (
        <div className="border border-caution/20 bg-caution-soft rounded-card p-5 text-sm text-caution">
          {gw ? '목록을 불러오지 못했습니다. 잠시 후 다시 시도하거나 필터를 "전체"로 되돌려 보세요.' : GW_ENV_MISSING}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState boxed message={
          total > 0 ? '이 쪽 번호에는 줄이 없습니다. 아래 버튼으로 첫 쪽으로 이동해 보세요.'
            : hasFilter ? '조건에 맞는 기관 라이선스가 없습니다. 필터를 "전체"로 되돌려 보세요.'
              : '등록된 기관 라이선스가 없습니다.'
        } />
      ) : (
        <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
          <div className="px-5 py-2.5 border-b border-rule text-xs text-ink-faint">
            {hasFilter ? '조건에 맞는 줄' : '전체'} {total.toLocaleString('ko-KR')}건 · {offset + 1}–{Math.min(offset + PAGE_SIZE, total)}번째 표시 · 시각은 한국 시간 · 표가 넓으니 옆으로 밀어 보세요
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-rule">
                  <th className={TH}>license_key<span className="block font-normal">라이선스 키</span></th>
                  <th className={TH}>키 상태<span className="block font-normal">앱 인증 기준</span></th>
                  {restColumns.map((c) => (
                    <th key={c} className={TH}>{c}<span className="block font-normal">{ORG_COLUMN_LABEL[c]}</span></th>
                  ))}
                  <th className={TH}>키의 PC 수<span className="block font-normal">license_keys.tier</span></th>
                  <th className={TH}>키의 만료<span className="block font-normal">license_keys.expires_at</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const k = Array.isArray(r.license_keys) ? r.license_keys[0] : r.license_keys
                  const st = k ? KEY_STATE_VIEW[keyState(k.is_active, k.expires_at, now)] : null
                  // 계약 값과 키 값이 어긋났는지 — 발급 함수 규칙(PC 수 + 'pc', 만료 = kstEndOfDayIso)
                  const wantExp = r.contract_end ? kstEndOfDayIso(r.contract_end) : null
                  const tierOff = k ? k.tier !== `${r.pc_count}pc` : false
                  const expOff = k && wantExp ? (k.expires_at ? new Date(k.expires_at).getTime() : null) !== new Date(wantExp).getTime() : false
                  return (
                    <tr key={r.license_key} className="border-b border-rule last:border-0 hover:bg-paper-shade transition-colors">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {k
                          ? <Link href={`${BASE_PATH}/${k.id}`} className="font-mono text-xs text-pen hover:underline">{r.license_key}</Link>
                          : <span className="font-mono text-xs text-ink">{r.license_key}</span>}
                      </td>
                      <td className={TD}>{st ? <span className={`inline-block text-xs px-2 py-0.5 rounded ${st.cls}`}>{st.label}</span> : '—'}</td>
                      {restColumns.map((c) => (
                        <td key={c} className={`${TD} ${c === 'org_name' ? 'text-ink font-semibold' : ''}`}>{cell(c, r)}</td>
                      ))}
                      <td className={`${TD} ${tierOff ? 'text-caution font-semibold' : ''}`}>{k?.tier ?? '—'}{tierOff ? ' (계약과 다름)' : ''}</td>
                      <td className={`${TD} ${expOff ? 'text-caution font-semibold' : ''}`}>
                        {k?.expires_at ? kstDateTime(k.expires_at) : '기한 없음'}{expOff ? ' (계약과 다름)' : ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!failed && <Pagination page={page} total={total} pageSize={PAGE_SIZE} buildHref={(p) => makeHref({ page: String(p) })} />}
    </PageContainer>
  )
}
