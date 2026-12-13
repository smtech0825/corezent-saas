/**
 * @파일: admin/gw-keys/page.tsx
 * @설명: 개인 라이선스 — 지니워크 라이선스 DB의 license_keys 표 목록.
 *        2026-12-13(수정계획 5-4): 칸을 한글 6개(키·상태·구분·구매자 메일·만료일·등록 PC)로 줄였다.
 *        나머지 칸은 상세 화면에 전부 있다. 구분 탭(기관·무료 체험·사이트 구매·직접 발급)과 발급 월 필터,
 *        시험 키(GW-TEST-) 기본 숨김 — 구분 규칙은 keyRules.keyKind 한 곳(Supabase 보기 010과 같은 순서).
 *        검색·필터·쪽 나누기는 작업 기록 화면과 같은 서버 방식(공용 ListFilterParts·Pagination).
 *        이 화면은 읽기만 한다 — 추가는 /admin/gw-keys/new, 수정은 줄을 눌러 상세에서.
 */

import Link from 'next/link'
import { requireAdminOrThrow } from '@/lib/require-admin'
import { parsePageParam } from '@/lib/validate'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import Pagination from '@/components/common/Pagination'
import { FilterPills, makeListHref, firstParam as first } from '@/app/admin/_components/ListFilterParts'
import { gwClient, GW_ENV_MISSING, KEY_COLUMNS, type KeyRow, type GwClient } from './_lib/gwDb'
import {
  keyState, keyKind, kstYmd, kstToday, kstMonthRange, tierPcCount, KEY_STATE_VIEW, KEY_KIND_LABEL, SOON_DAYS,
  TEST_KEY_PREFIX, PURCHASE_SOURCES, TRIAL_SOURCES,
} from './_lib/keyRules'
import { BTN_PRIMARY } from './_lib/formUi'
import { searchKeys } from './search-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: '개인 라이선스' }

const PAGE_SIZE = 30
const BASE_PATH = '/admin/gw-keys'

const KIND_OPTIONS = [
  { value: '', label: '전체' },
  { value: 'org', label: KEY_KIND_LABEL.org },
  { value: 'trial', label: KEY_KIND_LABEL.trial },
  { value: 'purchase', label: KEY_KIND_LABEL.purchase },
  { value: 'manual', label: KEY_KIND_LABEL.manual },
]
/** 직접 발급 = 구매·체험 출처가 아닌 것(출처가 비어 있는 줄 포함) — PostgREST or 조건 */
const MANUAL_OR = `source.is.null,source.not.in.(${[...PURCHASE_SOURCES, ...TRIAL_SOURCES].map((s) => `"${s}"`).join(',')})`
const TEST_LIKE = `${TEST_KEY_PREFIX}%`

/** 목록 필터 값 */
interface ListFilter { kind: string; state: string; month: string; like: string }

/**
 * @함수명: filteredKeys
 * @설명: 구분·상태·발급 월·검색어 조건을 건 license_keys 조회를 만듭니다(목록·시험 키 수 세기 공용).
 *        구분 필터는 기관 표가 붙어 있어야 걸리므로 select에 gw_org_licenses가 꼭 들어가야 한다.
 */
function filteredKeys(gw: GwClient, select: string, head: boolean, f: ListFilter) {
  let query = gw.from('license_keys').select(select, { count: 'exact', head })
  if (f.kind === 'org') query = query.not('gw_org_licenses', 'is', null)
  if (f.kind === 'trial') query = query.is('gw_org_licenses', null).in('source', [...TRIAL_SOURCES])
  if (f.kind === 'purchase') query = query.is('gw_org_licenses', null).in('source', [...PURCHASE_SOURCES])
  if (f.kind === 'manual') query = query.is('gw_org_licenses', null).or(MANUAL_OR)

  const now = new Date()
  const nowIso = now.toISOString()
  const soonIso = new Date(now.getTime() + SOON_DAYS * 86_400_000).toISOString()
  if (f.state === 'stopped') query = query.eq('is_active', false)
  if (f.state === 'expired') query = query.eq('is_active', true).lt('expires_at', nowIso)
  if (f.state === 'soon') query = query.eq('is_active', true).gte('expires_at', nowIso).lt('expires_at', soonIso)
  if (f.state === 'active') query = query.eq('is_active', true).or(`expires_at.is.null,expires_at.gte."${soonIso}"`)

  const range = kstMonthRange(f.month)
  if (range) query = query.gte('issued_at', range.from).lt('issued_at', range.to)
  if (f.like) query = query.or(`license_key.ilike.%${f.like}%,buyer_email.ilike.%${f.like}%`)
  return query
}

/** 발급 월 이름 — 올해는 「12월」, 다른 해는 「2025년 12월」 */
function monthLabel(month: string, thisYear: string): string {
  const [y, m] = month.split('-')
  return y === thisYear ? `${Number(m)}월` : `${y}년 ${Number(m)}월`
}
const STATE_OPTIONS = [
  { value: '', label: '전체' },
  { value: 'active', label: '사용 중' },
  { value: 'soon', label: `${SOON_DAYS}일 안에 만료` },
  { value: 'expired', label: '만료' },
  { value: 'stopped', label: '중지' },
]

type ListRow = KeyRow & {
  gw_org_licenses: { org_name: string } | { org_name: string }[] | null
  hwid_mapping: { count: number }[] | null
}

const TH = 'text-left px-3 py-2.5 text-xs text-ink-faint font-medium whitespace-nowrap'
const TD = 'px-3 py-2.5 whitespace-nowrap'

/** 개인 라이선스 목록 화면 — 주소의 검색·필터·쪽 번호로 서버에서 읽어 그린다 */
export default async function GwKeysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAdminOrThrow()

  const sp = await searchParams
  const page = parsePageParam(sp.page)
  const kind = KIND_OPTIONS.some((o) => o.value === first(sp.kind)) ? first(sp.kind) : ''
  const state = STATE_OPTIONS.some((o) => o.value === first(sp.state)) ? first(sp.state) : ''
  const month = kstMonthRange(first(sp.month)) ? first(sp.month) : ''
  const showTest = first(sp.test) === '1'
  // 검색어 — 주소·입력칸에는 입력한 글자 그대로(q), DB에는 이스케이프한 값(like)을 쓴다.
  // 둘을 나누지 않으면 쪽을 넘길 때마다 역슬래시가 겹쳐 쌓인다.
  // or() 구분자(콤마·괄호·따옴표·*)는 공백으로, LIKE 와일드카드(% _ \)는 글자 그대로 찾게 이스케이프한다.
  const q = first(sp.q).trim().slice(0, 80)
  const like = q.replace(/[,()*"]/g, ' ').replace(/[\\%_]/g, (m) => `\\${m}`).trim()

  const params = { kind, state, month, test: showTest ? '1' : '', q, page: String(page) }
  const makeHref = (patch: Record<string, string>) => makeListHref(BASE_PATH, params, patch)

  const gw = gwClient()
  let rows: ListRow[] = []
  let total = 0
  let failed = !gw
  let testCount = 0
  let months: string[] = []
  const offset = (page - 1) * PAGE_SIZE

  if (gw) {
    const f: ListFilter = { kind, state, month, like }
    // 기관 표·등록 PC 표를 한 번에 붙여 읽는다(외래키 관계). 시험 키 수·발급 월 목록은 함께 돌린다.
    let listQuery = filteredKeys(gw, `${KEY_COLUMNS}, gw_org_licenses(org_name), hwid_mapping(count)`, false, f)
      .order('id', { ascending: false })
    if (!showTest) listQuery = listQuery.not('license_key', 'like', TEST_LIKE)
    const [list, tests, issued] = await Promise.all([
      listQuery.range(offset, offset + PAGE_SIZE - 1),
      filteredKeys(gw, 'id, gw_org_licenses(org_name)', true, f).like('license_key', TEST_LIKE),
      // ponytail: 발급 시각을 전부 받아 달을 고른다 — 키가 수천 개가 되면 Supabase 보기(010)의 「발급 월」로 바꾼다
      gw.from('license_keys').select('issued_at'),
    ])
    if (list.error) {
      console.error('[gw-keys] 목록 조회 실패:', list.error.message)
      failed = true
    } else {
      rows = (list.data ?? []) as unknown as ListRow[]
      total = list.count ?? 0
    }
    testCount = tests.count ?? 0
    months = [...new Set((issued.data ?? []).map((r) => kstYmd(r.issued_at as string).slice(0, 7)).filter(Boolean))].sort().reverse()
  }

  const hasFilter = Boolean(kind || state || month || q)
  const thisYear = kstToday().slice(0, 4)
  const MONTH_OPTIONS = [{ value: '', label: '전체' }, ...months.map((m) => ({ value: m, label: monthLabel(m, thisYear) }))]
  const now = new Date()

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink font-serif">개인 라이선스</h1>
          <p className="text-sm text-ink-soft mt-1">
            지니워크 앱이 인증할 때 보는 키 목록입니다. 키를 누르면 모든 칸을 보고 고칠 수 있습니다.
          </p>
        </div>
        <Link href={`${BASE_PATH}/new`} className={BTN_PRIMARY}>라이선스 추가</Link>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <FilterPills basePath={BASE_PATH} label="구분" options={KIND_OPTIONS} current={kind} paramKey="kind" params={params} />
        <FilterPills basePath={BASE_PATH} label="상태" options={STATE_OPTIONS} current={state} paramKey="state" params={params} />
        {/* ponytail: 달마다 하나씩 늘어난다 — 12개를 넘으면 고르기 칸으로 바꾼다 */}
        {months.length > 0 && (
          <FilterPills basePath={BASE_PATH} label="발급 월" options={MONTH_OPTIONS} current={month} paramKey="month" params={params} />
        )}
        {/* 검색어는 주소가 아니라 요청 본문으로 보낸다 — 키 전체를 넣으면 상세 화면으로 바로 간다(search-actions.ts) */}
        <form action={searchKeys} className="flex items-center gap-1.5">
          {kind && <input type="hidden" name="kind" value={kind} />}
          {state && <input type="hidden" name="state" value={state} />}
          {month && <input type="hidden" name="month" value={month} />}
          {showTest && <input type="hidden" name="test" value="1" />}
          <input type="search" name="q" defaultValue={q} placeholder="키·메일 검색" aria-label="개인 라이선스 검색"
            className="w-48 bg-paper border border-rule rounded-full px-3 py-1 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark" />
          <button type="submit"
            className="px-2.5 py-1 rounded-full text-xs border border-rule text-ink-soft hover:text-ink hover:border-mark/40 transition-colors cursor-pointer">
            찾기
          </button>
        </form>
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
            : hasFilter ? '조건에 맞는 라이선스가 없습니다. 필터를 "전체"로 되돌려 보세요.'
              : '등록된 라이선스가 없습니다.'
        } />
      ) : (
        <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
          <div className="px-5 py-2.5 border-b border-rule text-xs text-ink-faint">
            {hasFilter ? '조건에 맞는 줄' : '전체'} {total.toLocaleString('ko-KR')}건 · {offset + 1}–{Math.min(offset + PAGE_SIZE, total)}번째 표시 · 시각은 한국 시간
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-rule">
                  <th className={TH}>키</th>
                  <th className={TH}>상태</th>
                  <th className={TH}>구분</th>
                  <th className={TH}>구매자 메일</th>
                  <th className={TH}>만료일</th>
                  <th className={TH}>등록 PC</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = KEY_STATE_VIEW[keyState(r.is_active, r.expires_at, now)]
                  const org = Array.isArray(r.gw_org_licenses) ? r.gw_org_licenses[0] : r.gw_org_licenses
                  const kindLabel = KEY_KIND_LABEL[keyKind(r.license_key, r.source, Boolean(org))]
                  const pcs = r.hwid_mapping?.[0]?.count ?? 0
                  const limit = tierPcCount(r.tier)
                  return (
                    <tr key={r.id} className="border-b border-rule last:border-0 hover:bg-paper-shade transition-colors">
                      <td className={TD}>
                        <Link href={`${BASE_PATH}/${r.id}`} className="font-mono text-xs text-pen hover:underline">{r.license_key}</Link>
                      </td>
                      <td className={TD}><span className={`inline-block text-xs px-2 py-0.5 rounded ${st.cls}`}>{st.label}</span></td>
                      <td className={`${TD} text-ink-soft`}>{kindLabel}{org ? ` · ${org.org_name}` : ''}</td>
                      <td className={`${TD} text-ink-soft`}>{r.buyer_email ?? '—'}</td>
                      <td className={`${TD} text-ink-soft`}>{r.expires_at ? kstYmd(r.expires_at) : '기한 없음'}</td>
                      <td className={`${TD} text-ink-soft`}>
                        {limit !== null ? `${pcs} / ${limit}대` : <>{pcs}대 · <span className="text-caution">PC 수 비어 있음</span></>}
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
