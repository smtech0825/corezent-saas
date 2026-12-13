/**
 * @파일: admin/gw-orgs/[id]/page.tsx
 * @설명: 기관 라이선스 한 줄 상세·수정 — gw_org_licenses의 칸 22개 전부와, 그 키가 앱 인증에 쓰는 값
 *        (license_keys), 서버가 계산한 이번 달 한도·남은 추가 개월을 보여 주고 수정 폼을 붙인다.
 *        주소의 번호는 키의 행 번호(license_keys.id)다 — 키 전체를 주소에 싣지 않으려고.
 *        읽기만 하는 화면이고, 쓰기는 ../actions.ts(updateOrg)가 한다.
 */

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdminOrThrow } from '@/lib/require-admin'
import PageContainer from '@/components/common/PageContainer'
import CopyButton from '@/components/common/CopyButton'
import { won } from '@/app/admin/org-license/_lib/orgLicenseSql'
import { gwClient, parseRowId, GW_ENV_MISSING } from '@/app/admin/gw-keys/_lib/gwDb'
import { keyState, kstDateTime, KEY_STATE_VIEW } from '@/app/admin/gw-keys/_lib/keyRules'
import { CARD_CLS, CARD_TITLE_CLS, NOTE_WARN } from '@/app/admin/gw-keys/_lib/formUi'
import { ORG_COLUMNS, ORG_COLUMN_LABEL, rowToInput, type OrgRow, type OrgColumn } from '../_lib/orgRow'
import OrgEditForm from './OrgEditForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: '기관 라이선스 수정' }

/** 저장된 값 표시 — 시각은 한국 시간, 금액은 쉼표 */
function shown(col: OrgColumn, row: OrgRow): string {
  const val = row[col]
  if (val === null || val === undefined || val === '') return '—'
  if (col === 'issued_at' || col === 'updated_at') return kstDateTime(String(val))
  if (col === 'base_package_krw' || col === 'extra_package_krw') return Number(val).toLocaleString('ko-KR')
  return String(val)
}

/** 기관 라이선스 상세 화면 — 한 줄의 22칸과 서버 계산 값(이번 달 한도·남은 개월)을 읽어 수정 폼과 함께 그린다 */
export default async function GwOrgDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminOrThrow()
  const id = parseRowId((await params).id)
  if (!id) notFound()

  const gw = gwClient()
  if (!gw) return <PageContainer variant="admin"><div className={NOTE_WARN}>{GW_ENV_MISSING}</div></PageContainer>

  // 키와 기관 줄을 한 번에 읽는다(서울 DB 왕복 1번 — 따로 읽으면 0.36초가 한 번 더 든다).
  // 기관 표의 license_key는 UNIQUE + 외래 키라 한 줄짜리로 붙는다(배열로 와도 첫 줄을 쓴다).
  const { data: keyRow, error: keyErr } = await gw
    .from('license_keys').select('id, license_key, tier, expires_at, is_active, buyer_email, gw_org_licenses(*)').eq('id', id).maybeSingle()
  if (keyErr) {
    console.error('[gw-orgs] 상세 조회 실패:', keyErr.message)
    return <PageContainer variant="admin"><div className={NOTE_WARN}>기관 라이선스를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div></PageContainer>
  }
  if (!keyRow) notFound()
  const key = keyRow.license_key as string
  const embedded = keyRow.gw_org_licenses as unknown
  const orgData = (Array.isArray(embedded) ? embedded[0] : embedded) ?? null
  if (!orgData) notFound()
  const org = orgData as OrgRow

  // 서버가 계산하는 값 — 앱이 실제로 보는 숫자다(화면에서 따로 계산하지 않는다)
  const [left, limit, pcs] = await Promise.all([
    gw.rpc('gw_org_extra_months_left', { p_left: org.extra_months_left, p_base_month: org.extra_base_month }),
    gw.rpc('gw_org_monthly_limit', { p_key: key }),
    gw.from('hwid_mapping').select('hwid', { count: 'exact', head: true }).eq('license_key', key),
  ])
  const leftNow = typeof left.data === 'number' ? left.data : null
  const limitNow = limit.data === null || limit.data === undefined ? null : Number(limit.data)
  const st = KEY_STATE_VIEW[keyState(keyRow.is_active as boolean, keyRow.expires_at as string | null)]

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <Link href="/admin/gw-orgs" className="text-xs text-ink-faint hover:text-ink">← 기관 라이선스 목록</Link>
        <div className="flex flex-wrap items-center gap-3 mt-1">
          <h1 className="text-2xl font-bold text-ink font-serif">{org.org_name}</h1>
          <span className={`inline-block text-xs px-2 py-0.5 rounded ${st.cls}`}>키 {st.label}</span>
          <span className="font-mono text-sm text-ink-soft break-all">{key}</span>
          <CopyButton value={key} title="키 복사" iconSize={13}
            className="inline-flex items-center gap-1 text-xs border border-rule rounded-md px-2 py-1 text-ink-soft hover:text-ink"
            labels={{ idle: '키 복사', copied: '복사했습니다' }} />
        </div>
      </div>

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>지금 앱에 적용되는 값</h2>
        <dl className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 text-sm">
          <div><dt className="text-xs text-ink-faint">이번 달 한도</dt><dd className="text-ink font-semibold">{limitNow !== null && Number.isFinite(limitNow) ? won(limitNow) : '확인 못 함'}</dd></div>
          <div><dt className="text-xs text-ink-faint">1인당 이번 달 몫</dt><dd className="text-ink font-semibold">{limitNow !== null && Number.isFinite(limitNow) && org.pc_count > 0 ? won(Math.floor(limitNow / org.pc_count)) : '확인 못 함'}</dd></div>
          <div><dt className="text-xs text-ink-faint">추가분 남은 개월(지금)</dt><dd className="text-ink font-semibold">{leftNow !== null ? `${leftNow}개월` : '확인 못 함'}</dd></div>
          <div><dt className="text-xs text-ink-faint">등록된 PC</dt><dd className="text-ink font-semibold">{pcs.error ? '확인 못 함' : `${pcs.count ?? 0}대`} / {org.pc_count}대</dd></div>
          <div><dt className="text-xs text-ink-faint">키의 PC 수 <span className="font-mono text-[10px] opacity-70">tier</span></dt><dd className="text-ink font-semibold">{(keyRow.tier as string | null) ?? '—'}</dd></div>
          <div><dt className="text-xs text-ink-faint">키의 만료 <span className="font-mono text-[10px] opacity-70">expires_at</span></dt><dd className="text-ink font-semibold">{keyRow.expires_at ? kstDateTime(keyRow.expires_at as string) : '기한 없음'}</dd></div>
        </dl>
        <p className="text-xs text-ink-soft mt-4 border-t border-rule pt-3">
          키를 중지하거나 등록된 PC를 초기화하려면{' '}
          <Link href={`/admin/gw-keys/${id}`} className="text-pen hover:underline">개인 라이선스 화면의 이 키</Link>에서 합니다.
          상태(status)를 정지·미납·해지로 바꾸면 AI 크레딧 사용이 멈추고, 앱 인증 자체는 키의 사용 여부와 만료가 정합니다.
        </p>
      </div>

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>표에 저장된 값 (gw_org_licenses · 22칸)</h2>
        <dl className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          {ORG_COLUMNS.map((col) => (
            <div key={col}>
              <dt className="text-xs text-ink-faint">{ORG_COLUMN_LABEL[col]} <span className="font-mono text-[10px] opacity-70">{col}</span></dt>
              <dd className={`text-ink break-all ${col === 'license_key' ? 'font-mono' : ''}`}>{shown(col, org)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {leftNow === null ? (
        <div className={NOTE_WARN}>추가분 남은 개월을 확인하지 못해 수정 폼을 열지 않았습니다. 잠시 후 새로 고쳐 주세요.</div>
      ) : (
        <OrgEditForm id={id} initial={rowToInput(org, leftNow)} initialStatus={org.status} storedLeft={org.extra_months_left} storedBaseMonth={org.extra_base_month}
          keyNow={{ tier: (keyRow.tier as string | null) ?? null, expiresAt: (keyRow.expires_at as string | null) ?? null, email: (keyRow.buyer_email as string | null) ?? null }} />
      )}
    </PageContainer>
  )
}
