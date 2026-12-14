/**
 * @파일: admin/gw-orgs/page.tsx
 * @설명: 기관 라이선스 — 지니워크 라이선스 DB의 gw_org_licenses 표 목록.
 *        2026-12-13(수정계획 5-4): 칸을 한글 4개(기관명·상태·계약 종료일·PC 수)로 줄였다. 22칸 전부는 상세 화면에.
 *        그 키가 앱 인증에 실제로 쓰는 값(license_keys의 PC 수·만료·사용 여부)이 계약과 어긋나거나
 *        키가 쓸 수 없는 상태면 상태 칸 안에 배지로 띄운다. 시험 키(GW-TEST-)는 기본으로 숨긴다.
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
import { keyState, kstEndOfDayIso, KEY_STATE_VIEW, TEST_KEY_PREFIX } from '@/app/admin/gw-keys/_lib/keyRules'
import { BTN_PRIMARY, BTN_SECONDARY } from '@/app/admin/gw-keys/_lib/formUi'
import { searchOrgs } from '@/app/admin/gw-keys/search-actions'
import { ORG_STATUS_OPTIONS, ORG_STATUS_VIEW, type OrgRow } from './_lib/orgRow'
import { orgFilters, parseOrgFilter } from './_lib/orgQuery'
import ListCsvButton from '@/app/admin/_components/ListCsvButton'
import { exportOrgsCsv } from '@/app/admin/gw-keys/csv-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: '기관 계약' }

const PAGE_SIZE = 30
const BASE_PATH = '/admin/gw-orgs'

const STATUS_OPTIONS = [{ value: '', label: '전체' }, ...ORG_STATUS_OPTIONS.map((o) => ({ value: o.value as string, label: ORG_STATUS_VIEW[o.value].label }))]
const TEST_LIKE = `${TEST_KEY_PREFIX}%`

type KeyPart = { id: number; tier: string | null; expires_at: string | null; is_active: boolean }
type ListRow = Pick<OrgRow, 'license_key' | 'org_name' | 'status' | 'contract_end' | 'pc_count'> & { license_keys: KeyPart | KeyPart[] | null }
/** 목록이 읽는 칸 — 화면에 쓰는 것만 */
const LIST_SELECT = 'license_key, org_name, status, contract_end, pc_count, license_keys(id, tier, expires_at, is_active)'
const BADGE = 'inline-block text-xs px-2 py-0.5 rounded'
const WARN_BADGE = `${BADGE} text-caution bg-caution-soft border border-caution/20`

const TH = 'text-left px-3 py-2.5 text-xs text-ink-faint font-medium whitespace-nowrap'
const TD = 'px-3 py-2.5 whitespace-nowrap text-ink-soft'

/** 기관 라이선스 목록 화면 — 주소의 검색·필터·쪽 번호로 서버에서 읽어 그린다 */
export default async function GwOrgsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOrThrow()

  const sp = await searchParams
  const page = parsePageParam(sp.page)
  // 조건 검사·검색어 이스케이프는 CSV 내보내기와 같은 함수 한 곳(_lib/orgQuery)
  const { status, q, like, showTest } = parseOrgFilter({ status: first(sp.status), q: first(sp.q), test: first(sp.test) })

  const params = { status, test: showTest ? '1' : '', q, page: String(page) }
  const makeHref = (patch: Record<string, string>) => makeListHref(BASE_PATH, params, patch)

  const gw = gwClient()
  let rows: ListRow[] = []
  let total = 0
  let failed = !gw
  let testCount = 0
  const offset = (page - 1) * PAGE_SIZE

  if (gw) {
    let listQuery = orgFilters(gw, LIST_SELECT, false, status, like).order('issued_at', { ascending: false })
    if (!showTest) listQuery = listQuery.not('license_key', 'like', TEST_LIKE)
    const [list, tests] = await Promise.all([
      listQuery.range(offset, offset + PAGE_SIZE - 1),
      orgFilters(gw, 'license_key', true, status, like).like('license_key', TEST_LIKE),
    ])
    if (list.error) {
      console.error('[gw-orgs] 목록 조회 실패:', list.error.message)
      failed = true
    } else {
      rows = (list.data ?? []) as unknown as ListRow[]
      total = list.count ?? 0
    }
    testCount = tests.count ?? 0
  }

  const hasFilter = Boolean(status || q)
  const now = new Date()

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink font-serif">기관 계약</h1>
          <p className="text-sm text-ink-soft mt-1">
            기관 계약 목록입니다. 기관명을 누르면 모든 칸을 보고 계약·크레딧을 고치거나 충전할 수 있습니다.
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
          {showTest && <input type="hidden" name="test" value="1" />}
          <input type="search" name="q" defaultValue={q} placeholder="기관명·키·담당자·사업자번호" aria-label="기관 라이선스 검색"
            className="w-56 bg-paper border border-rule rounded-full px-3 py-1 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark" />
          <button type="submit"
            className="px-2.5 py-1 rounded-full text-xs border border-rule text-ink-soft hover:text-ink hover:border-mark/40 transition-colors cursor-pointer">
            찾기
          </button>
        </form>
        {/* CSV — 지금 화면 조건 그대로(수정계획 5-11). 담당자 연락처는 넣지 않는다 */}
        {!failed && total > 0 && (
          <ListCsvButton
            title="기관 계약 목록을 CSV로 내보낼까요?"
            rows={[
              { label: '대상', value: `${hasFilter ? '지금 화면 조건에 맞는' : '전체'} ${total.toLocaleString('ko-KR')}곳${showTest ? '(시험 키 포함)' : ''}` },
              { label: '칸', value: '기관명·상태·PC 수·계약 시작일·계약 종료일' },
            ]}
            body="담당자 이름·메일·전화는 넣지 않습니다. 누가 언제 내보냈는지 기록이 남습니다."
            filename="geniework-orgs"
            unit="곳을"
            run={exportOrgsCsv.bind(null, { status, q, test: showTest ? '1' : '' })}
          />
        )}
      </div>

      {/* 시험 키는 기본으로 숨긴다 — 숨긴 수와 보기 링크를 늘 띄운다(조건에 맞는 시험 키가 있을 때) */}
      {!failed && testCount > 0 && (
        <p className="text-xs text-ink-faint">
          {showTest ? `시험 키(${TEST_KEY_PREFIX}) ${testCount}개를 함께 보는 중` : `시험 키(${TEST_KEY_PREFIX}) ${testCount}개 숨김`} ·{' '}
          <Link href={makeHref({ test: showTest ? '' : '1', page: '' })} className="text-pen hover:underline">
            {showTest ? '숨기기' : '보기'}
          </Link>
        </p>
      )}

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
            {hasFilter ? '조건에 맞는 줄' : '전체'} {total.toLocaleString('ko-KR')}건 · {offset + 1}–{Math.min(offset + PAGE_SIZE, total)}번째 표시
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-rule">
                  <th className={TH}>기관명</th>
                  <th className={TH}>상태</th>
                  <th className={TH}>계약 종료일</th>
                  <th className={TH}>PC 수</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const k = Array.isArray(r.license_keys) ? r.license_keys[0] : r.license_keys
                  const ks = k ? keyState(k.is_active, k.expires_at, now) : null
                  const org = ORG_STATUS_VIEW[r.status] ?? { label: r.status, cls: 'text-ink-soft bg-paper-shade border border-rule' }
                  // 계약 값과 키 값이 어긋났는지 — 발급 함수 규칙(PC 수 + 'pc', 만료 = kstEndOfDayIso)
                  const wantExp = r.contract_end ? kstEndOfDayIso(r.contract_end) : null
                  const tierOff = k ? k.tier !== `${r.pc_count}pc` : false
                  const expOff = k && wantExp ? (k.expires_at ? new Date(k.expires_at).getTime() : null) !== new Date(wantExp).getTime() : false
                  return (
                    <tr key={r.license_key} className="border-b border-rule last:border-0 hover:bg-paper-shade transition-colors">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {k
                          ? <Link href={`${BASE_PATH}/${k.id}`} className="text-pen font-semibold hover:underline">{r.org_name}</Link>
                          : <span className="text-ink font-semibold">{r.org_name}</span>}
                      </td>
                      <td className={TD}>
                        <span className="flex flex-wrap items-center gap-1">
                          <span className={`${BADGE} ${org.cls}`}>{org.label}</span>
                          {/* 키 쪽 이상만 배지로 — 평소(키 사용 중·계약과 같음)에는 아무것도 붙지 않는다 */}
                          {!k && <span className={WARN_BADGE}>키 없음</span>}
                          {ks && ks !== 'active' && <span className={`${BADGE} ${KEY_STATE_VIEW[ks].cls}`}>키 {KEY_STATE_VIEW[ks].label}</span>}
                          {tierOff && <span className={WARN_BADGE} title={`키의 PC 수: ${k?.tier ?? '비어 있음'}`}>PC 수가 계약과 다름</span>}
                          {expOff && <span className={WARN_BADGE}>만료일이 계약과 다름</span>}
                        </span>
                      </td>
                      <td className={TD}>{r.contract_end ?? '—'}</td>
                      <td className={TD}>{r.pc_count}대</td>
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
