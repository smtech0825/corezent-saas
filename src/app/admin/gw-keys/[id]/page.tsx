/**
 * @파일: admin/gw-keys/[id]/page.tsx
 * @설명: 개인 라이선스 한 줄 상세·수정 — license_keys의 칸 전부, 등록된 PC 목록(hwid_mapping),
 *        평생 누적 등록 대수, 연결 상태(기관·사이트 구매·카드 구독)를 보여 주고 수정 폼을 붙인다.
 *        주소에는 키 대신 행 번호(id)만 싣는다 — 키 전체가 서버 요청 기록에 남지 않게.
 *        읽기만 하는 화면이고, 쓰기는 ../actions.ts(updateKey·resetKeyHwids)가 한다.
 */

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdminOrThrow } from '@/lib/require-admin'
import PageContainer from '@/components/common/PageContainer'
import CopyButton from '@/components/common/CopyButton'
import { gwClient, parseRowId, GW_ENV_MISSING, KEY_COLUMNS, type KeyRow } from '../_lib/gwDb'
import { loadKeyContext, termsLockOf } from '../_lib/keyContext'
import { keyState, kstDateTime, kstToday, tierPcCount, KEY_STATE_VIEW } from '../_lib/keyRules'
import { CARD_CLS, CARD_TITLE_CLS, NOTE_WARN } from '../_lib/formUi'
import KeyEditForm from './KeyEditForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: '개인 라이선스 수정' }

interface HwidRow { hwid: string; device_name: string | null; created_at: string }

/** 개인 라이선스 상세 화면 — 한 줄의 모든 칸·등록 PC·연결 상태를 읽어 수정 폼과 함께 그린다 */
export default async function GwKeyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminOrThrow()
  const id = parseRowId((await params).id)
  if (!id) notFound()

  const gw = gwClient()
  if (!gw) {
    return <PageContainer variant="admin"><div className={NOTE_WARN}>{GW_ENV_MISSING}</div></PageContainer>
  }

  const { data: found, error } = await gw.from('license_keys').select(KEY_COLUMNS).eq('id', id).maybeSingle()
  if (error) {
    console.error('[gw-keys] 상세 조회 실패:', error.message)
    return <PageContainer variant="admin"><div className={NOTE_WARN}>라이선스를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div></PageContainer>
  }
  if (!found) notFound()
  const row = found as unknown as KeyRow

  // 등록 PC·누적 등록 기록·규칙값·연결 상태를 함께 읽는다(하나가 실패해도 나머지는 보여 준다)
  const [hw, ev, cfg, ctx] = await Promise.all([
    gw.from('hwid_mapping').select('hwid, device_name, created_at').eq('license_key', row.license_key).order('created_at', { ascending: true }),
    gw.from('license_event_log').select('hwid').eq('license_key', row.license_key).eq('event_type', 'register'),
    gw.from('license_program_config').select('lifetime_pc_multiplier').maybeSingle(),
    loadKeyContext(gw, row.license_key),
  ])
  const hwids = (hw.data ?? []) as HwidRow[]
  const pc = tierPcCount(row.tier)
  // 평생 상한 = PC 수 × 배수(소수점 버림) — 앱 DB 등록 함수(register_geniework_hwid)와 같은 식
  const everSeen = ev.error ? null : new Set((ev.data ?? []).map((e) => e.hwid as string).filter(Boolean)).size
  const multiplier = Number(cfg.data?.lifetime_pc_multiplier ?? NaN)
  const lifetimeCap = pc !== null && Number.isFinite(multiplier) ? Math.floor(pc * multiplier) : null

  const lock = ctx ? termsLockOf(ctx, row.ls_order_id) : null
  const st = KEY_STATE_VIEW[keyState(row.is_active, row.expires_at)]

  const cells: [string, string, React.ReactNode][] = [
    ['id', '번호', row.id],
    ['license_key', '라이선스 키', <span key="k" className="font-mono">{row.license_key}</span>],
    ['tier', 'PC 수', row.tier ?? '비어 있음(결제 대기)'],
    ['product', '제품', row.product],
    ['source', '출처', row.source ?? '—'],
    ['buyer_email', '구매자 메일', row.buyer_email ?? '—'],
    ['expires_at', '만료(한국 시간)', row.expires_at ? kstDateTime(row.expires_at) : '기한 없음'],
    ['is_active', '사용 여부', row.is_active ? 'true (사용)' : 'false (중지)'],
    ['issued_at', '발급(한국 시간)', kstDateTime(row.issued_at)],
    ['ls_order_id', '결제사 주문 번호', row.ls_order_id ?? '—'],
    ['plan', '결제 주기', row.plan ?? '—'],
  ]

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <Link href="/admin/gw-keys" className="text-xs text-ink-faint hover:text-ink">← 개인 라이선스 목록</Link>
        <div className="flex flex-wrap items-center gap-3 mt-1">
          <h1 className="text-2xl font-bold text-ink font-mono break-all">{row.license_key}</h1>
          <span className={`inline-block text-xs px-2 py-0.5 rounded ${st.cls}`}>{st.label}</span>
          <CopyButton value={row.license_key} title="키 복사" iconSize={13}
            className="inline-flex items-center gap-1 text-xs border border-rule rounded-md px-2 py-1 text-ink-soft hover:text-ink"
            labels={{ idle: '키 복사', copied: '복사했습니다' }} />
        </div>
      </div>

      {!ctx && (
        <div className={NOTE_WARN}>이 키의 연결 상태(기관·구독)를 확인하지 못했습니다. 저장은 막아 두었으니 잠시 후 새로 고쳐 주세요.</div>
      )}

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>표에 저장된 값 (license_keys)</h2>
        <dl className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3 text-sm">
          {cells.map(([col, label, value]) => (
            <div key={col}>
              <dt className="text-xs text-ink-faint">{label} <span className="font-mono text-[10px] opacity-70">{col}</span></dt>
              <dd className="text-ink break-all">{value}</dd>
            </div>
          ))}
        </dl>
        {ctx && (
          <p className="text-xs text-ink-soft mt-4 border-t border-rule pt-3">
            {ctx.orgName !== null && <>기관 키입니다(<b className="text-ink">{ctx.orgName}</b>). </>}
            {ctx.site && <>사이트 구매로 만들어진 키입니다(사이트 쪽 상태: {ctx.site.status}). </>}
            {ctx.hasSubscription && <>카드 구독에 연결돼 있습니다. </>}
            {ctx.orgName === null && !ctx.site && (row.ls_order_id
              ? <>결제사 주문 번호는 있는데 사이트 주문을 찾지 못한 키입니다.</>
              : <>사이트 주문과 연결되지 않은 키입니다(직접 발급).</>)}
          </p>
        )}
      </div>

      {ctx && (
        <KeyEditForm
          row={{ id: row.id, tier: row.tier, buyer_email: row.buyer_email, expires_at: row.expires_at, is_active: row.is_active, plan: row.plan }}
          lock={lock}
          orgHref={lock === 'org' ? `/admin/gw-orgs/${row.id}` : null}
          hwidCount={hwids.length}
          today={kstToday()}
        />
      )}

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>등록된 PC (hwid_mapping) · {hwids.length}대{pc !== null ? ` / ${pc}대` : ''}</h2>
        <p className="text-xs text-ink-soft mb-3">
          지금까지 이 키로 등록된 적이 있는 PC는 {everSeen ?? '?'}대입니다{lifetimeCap !== null ? ` (평생 상한 ${lifetimeCap}대)` : ''}.
          PC를 초기화해도 이 누적 대수는 줄지 않습니다 — 상한에 걸려 새 PC가 등록되지 않으면 PC 수를 올려야 합니다.
        </p>
        {hw.error ? (
          <p className="text-sm text-caution">등록 PC 목록을 불러오지 못했습니다.</p>
        ) : hwids.length === 0 ? (
          <p className="text-sm text-ink-soft">등록된 PC가 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-rule text-left text-xs text-ink-faint">
                  <th className="py-2 pr-3 font-medium">device_name · PC 이름</th>
                  <th className="py-2 pr-3 font-medium">hwid</th>
                  <th className="py-2 font-medium">created_at · 등록(한국 시간)</th>
                </tr>
              </thead>
              <tbody>
                {hwids.map((h) => (
                  <tr key={h.hwid} className="border-b border-rule last:border-0">
                    <td className="py-2 pr-3 text-ink">{h.device_name ?? '—'}</td>
                    <td className="py-2 pr-3 font-mono text-xs text-ink-faint break-all">{h.hwid}</td>
                    <td className="py-2 text-ink-soft whitespace-nowrap">{kstDateTime(h.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageContainer>
  )
}
