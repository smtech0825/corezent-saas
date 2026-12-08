/**
 * @파일: admin/gw-keys/page.tsx
 * @설명: 개인 라이선스 — 지니워크 라이선스 DB의 license_keys 표를 그대로 보여 주는 목록.
 *        표의 칸 11개를 빠짐없이, 표에 있는 순서대로 보여 준다(+ 상태·등록 PC 수·기관명).
 *        기본값은 전체다 — 기관 키도 이 표에 들어 있으므로 숨기지 않고 구분 필터만 둔다.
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
import { gwClient, GW_ENV_MISSING, KEY_COLUMNS, type KeyRow } from './_lib/gwDb'
import { keyState, kstDateTime, KEY_STATE_VIEW, SOON_DAYS } from './_lib/keyRules'
import { BTN_PRIMARY } from './_lib/formUi'
import { searchKeys } from './search-actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: '개인 라이선스' }

const PAGE_SIZE = 30
const BASE_PATH = '/admin/gw-keys'

const KIND_OPTIONS = [
  { value: '', label: '전체' },
  { value: 'personal', label: '개인' },
  { value: 'org', label: '기관 키' },
]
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
  // 검색어 — 주소·입력칸에는 입력한 글자 그대로(q), DB에는 이스케이프한 값(like)을 쓴다.
  // 둘을 나누지 않으면 쪽을 넘길 때마다 역슬래시가 겹쳐 쌓인다.
  // or() 구분자(콤마·괄호·따옴표·*)는 공백으로, LIKE 와일드카드(% _ \)는 글자 그대로 찾게 이스케이프한다.
  const q = first(sp.q).trim().slice(0, 80)
  const like = q.replace(/[,()*"]/g, ' ').replace(/[\\%_]/g, (m) => `\\${m}`).trim()

  const params = { kind, state, q, page: String(page) }
  const makeHref = (patch: Record<string, string>) => makeListHref(BASE_PATH, params, patch)

  const gw = gwClient()
  let rows: ListRow[] = []
  let total = 0
  let failed = !gw
  const offset = (page - 1) * PAGE_SIZE

  if (gw) {
    // 기관 표·등록 PC 표를 한 번에 붙여 읽는다(외래키 관계). 구분 필터는 기관 표에 행이 있는지로 가른다.
    let query = gw
      .from('license_keys')
      .select(`${KEY_COLUMNS}, gw_org_licenses(org_name), hwid_mapping(count)`, { count: 'exact' })
      .order('id', { ascending: false })
    if (kind === 'personal') query = query.is('gw_org_licenses', null)
    if (kind === 'org') query = query.not('gw_org_licenses', 'is', null)

    const now = new Date()
    const nowIso = now.toISOString()
    const soonIso = new Date(now.getTime() + SOON_DAYS * 86_400_000).toISOString()
    if (state === 'stopped') query = query.eq('is_active', false)
    if (state === 'expired') query = query.eq('is_active', true).lt('expires_at', nowIso)
    if (state === 'soon') query = query.eq('is_active', true).gte('expires_at', nowIso).lt('expires_at', soonIso)
    if (state === 'active') query = query.eq('is_active', true).or(`expires_at.is.null,expires_at.gte."${soonIso}"`)
    if (like) query = query.or(`license_key.ilike.%${like}%,buyer_email.ilike.%${like}%`)

    const { data, error, count } = await query.range(offset, offset + PAGE_SIZE - 1)
    if (error) {
      console.error('[gw-keys] 목록 조회 실패:', error.message)
      failed = true
    } else {
      rows = (data ?? []) as unknown as ListRow[]
      total = count ?? 0
    }
  }

  const hasFilter = Boolean(kind || state || q)
  const now = new Date()

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink font-serif">개인 라이선스</h1>
          <p className="text-sm text-ink-soft mt-1">
            지니워크 라이선스 DB의 <span className="font-mono text-xs">license_keys</span> 표입니다. 앱이 인증할 때 보는 값이 그대로 나옵니다. 줄을 누르면 수정할 수 있습니다.
          </p>
        </div>
        <Link href={`${BASE_PATH}/new`} className={BTN_PRIMARY}>라이선스 추가</Link>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <FilterPills basePath={BASE_PATH} label="구분" options={KIND_OPTIONS} current={kind} paramKey="kind" params={params} />
        <FilterPills basePath={BASE_PATH} label="상태" options={STATE_OPTIONS} current={state} paramKey="state" params={params} />
        {/* 검색어는 주소가 아니라 요청 본문으로 보낸다 — 키 전체를 넣으면 상세 화면으로 바로 간다(search-actions.ts) */}
        <form action={searchKeys} className="flex items-center gap-1.5">
          {kind && <input type="hidden" name="kind" value={kind} />}
          {state && <input type="hidden" name="state" value={state} />}
          <input type="search" name="q" defaultValue={q} placeholder="키·메일 검색" aria-label="개인 라이선스 검색"
            className="w-48 bg-paper border border-rule rounded-full px-3 py-1 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark" />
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
                  <th className={TH}>id</th>
                  <th className={TH}>license_key<span className="block font-normal">라이선스 키</span></th>
                  <th className={TH}>상태</th>
                  <th className={TH}>tier<span className="block font-normal">PC 수</span></th>
                  <th className={TH}>등록 PC</th>
                  <th className={TH}>product</th>
                  <th className={TH}>source<span className="block font-normal">출처</span></th>
                  <th className={TH}>buyer_email<span className="block font-normal">구매자 메일</span></th>
                  <th className={TH}>expires_at<span className="block font-normal">만료</span></th>
                  <th className={TH}>is_active<span className="block font-normal">사용 여부</span></th>
                  <th className={TH}>issued_at<span className="block font-normal">발급</span></th>
                  <th className={TH}>ls_order_id</th>
                  <th className={TH}>plan<span className="block font-normal">결제 주기</span></th>
                  <th className={TH}>기관</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = KEY_STATE_VIEW[keyState(r.is_active, r.expires_at, now)]
                  const org = Array.isArray(r.gw_org_licenses) ? r.gw_org_licenses[0] : r.gw_org_licenses
                  const pcs = r.hwid_mapping?.[0]?.count ?? 0
                  return (
                    <tr key={r.id} className="border-b border-rule last:border-0 hover:bg-paper-shade transition-colors">
                      <td className={`${TD} text-ink-faint`}>{r.id}</td>
                      <td className={TD}>
                        <Link href={`${BASE_PATH}/${r.id}`} className="font-mono text-xs text-pen hover:underline">{r.license_key}</Link>
                      </td>
                      <td className={TD}><span className={`inline-block text-xs px-2 py-0.5 rounded ${st.cls}`}>{st.label}</span></td>
                      <td className={`${TD} text-ink`}>{r.tier ?? <span className="text-caution">비어 있음</span>}</td>
                      <td className={`${TD} text-ink-soft`}>{pcs}대</td>
                      <td className={`${TD} text-ink-soft`}>{r.product}</td>
                      <td className={`${TD} text-ink-soft`}>{r.source ?? '—'}</td>
                      <td className={`${TD} text-ink-soft`}>{r.buyer_email ?? '—'}</td>
                      <td className={`${TD} text-ink-soft`}>{r.expires_at ? kstDateTime(r.expires_at) : '기한 없음'}</td>
                      <td className={`${TD} text-ink-soft`}>{r.is_active ? 'true' : 'false'}</td>
                      <td className={`${TD} text-ink-faint`}>{kstDateTime(r.issued_at)}</td>
                      <td className={`${TD} text-ink-faint font-mono text-xs`}>{r.ls_order_id ?? '—'}</td>
                      <td className={`${TD} text-ink-soft`}>{r.plan ?? '—'}</td>
                      <td className={`${TD} text-ink-soft`}>{org ? org.org_name : '—'}</td>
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
