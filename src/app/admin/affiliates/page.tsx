/**
 * @파일: admin/affiliates/page.tsx
 * @설명: 제휴 관리(관리자) — 프로그램 설정 편집, 검토 필요 커미션, 제휴자 목록·전환·할인 발급.
 *        데이터 집계는 서버에서 수행, 변경은 서버 액션(actions.ts) + 030 원자 RPC 경유.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { getAffiliateConfig } from '@/lib/affiliate'
import { currencyFractionDigits, formatMoney } from '@/lib/money'
import ConfigEditor from './ConfigEditor'
import { ConvertButton, IssueDiscountForm, ResolveButton } from './AffiliateActions'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import { requireAdminPage } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'

export const metadata = { title: '제휴 관리' }

/** 크레딧 금액(통화 최소단위 정수) → 통화 표기. 통화는 affiliate_program_config.currency를 따른다 */
function credit(minor: number, currency: string): string {
  return formatMoney(minor, currency)
}

type Agg = { pendingEligible: number; pendingHeld: number; approved: number; paid: number; reversed: number }

export default async function AdminAffiliatesPage() {
  await requireAdminPage()
  const admin = createAdminClient()

  const [cfg, { data: commissionsRaw }, { data: ledgerRaw }] = await Promise.all([
    getAffiliateConfig(),
    admin.from('affiliate_commissions')
      .select('id, referrer_user_id, status, commission_amount_cents, available_at, needs_admin_review, review_reason'),
    admin.from('store_credit_ledger').select('user_id, delta_cents'),
  ])

  const commissions = (commissionsRaw ?? []) as Array<{
    id: string; referrer_user_id: string; status: string; commission_amount_cents: number
    available_at: string; needs_admin_review: boolean; review_reason: string | null
  }>
  const ledger = (ledgerRaw ?? []) as Array<{ user_id: string; delta_cents: number }>

  const now = Date.now()
  const aggByRef = new Map<string, Agg>()
  for (const c of commissions) {
    const a = aggByRef.get(c.referrer_user_id) ?? { pendingEligible: 0, pendingHeld: 0, approved: 0, paid: 0, reversed: 0 }
    const cents = c.commission_amount_cents ?? 0
    if (c.status === 'pending') {
      if (new Date(c.available_at).getTime() <= now) a.pendingEligible += cents
      else a.pendingHeld += cents
    } else if (c.status === 'approved') a.approved += cents
    else if (c.status === 'paid') a.paid += cents
    else if (c.status === 'reversed') a.reversed += cents
    aggByRef.set(c.referrer_user_id, a)
  }

  const balByUser = new Map<string, number>()
  for (const l of ledger) balByUser.set(l.user_id, (balByUser.get(l.user_id) ?? 0) + (l.delta_cents ?? 0))

  const refIds = [...aggByRef.keys()]
  const { data: profsRaw } = refIds.length
    ? await admin.from('profiles').select('id, name, affiliate_code, payout_account_number').in('id', refIds)
    : { data: [] as Array<{ id: string; name: string | null; affiliate_code: string | null; payout_account_number: string | null }> }
  const profMap = new Map((profsRaw ?? []).map((p) => [p.id, p]))

  const affiliates = refIds
    .map((id) => ({
      referrerId: id,
      name: profMap.get(id)?.name ?? '(이름 없음)',
      code: profMap.get(id)?.affiliate_code ?? '—',
      hasPayout: !!profMap.get(id)?.payout_account_number,
      ...(aggByRef.get(id) as Agg),
      balanceCents: balByUser.get(id) ?? 0,
    }))
    .sort((a, b) => b.pendingEligible - a.pendingEligible)

  const flagged = commissions
    .filter((c) => c.needs_admin_review)
    .map((c) => ({
      id: c.id,
      referrerName: profMap.get(c.referrer_user_id)?.name ?? c.referrer_user_id.slice(0, 8),
      amountCents: c.commission_amount_cents ?? 0,
      reason: c.review_reason ?? '',
    }))

  // 크레딧 통화 — 설정에 없으면 빈 값(임의 통화 가정 금지). 표시·입력 환산이 같은 값을 쓴다.
  const creditCurrency = (cfg?.currency ?? '').trim()
  const minWon = cfg
    ? String(Math.round(cfg.min_payout_credit / 10 ** currencyFractionDigits(creditCurrency)))
    : '5000'

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">제휴 관리</h1>
        <p className="text-sm text-ink-soft mt-1">프로그램 규칙 설정, 커미션 전환, 어뷰징 검토, 크레딧 할인 발급.</p>
      </div>

      {/* 설정 편집기 */}
      {cfg ? (
        <ConfigEditor
          minPayoutWon={minWon}
          initial={{
            program_enabled:       cfg.program_enabled,
            commission_type:       cfg.commission_type,
            commission_value:      cfg.commission_value,
            is_recurring:          cfg.is_recurring,
            recurring_months_cap:  cfg.recurring_months_cap,
            cookie_days:           cfg.cookie_days,
            hold_days:             cfg.hold_days,
            min_payout_credit:     cfg.min_payout_credit,
            currency:              cfg.currency,
            self_referral_blocked: cfg.self_referral_blocked,
          }}
        />
      ) : (
        <div className="bg-danger-soft border border-danger/30 text-danger text-sm px-4 py-3 rounded-xl">
          affiliate_program_config를 불러오지 못했습니다(028 적용 여부 확인).
        </div>
      )}

      {/* 검토 필요 */}
      <section>
        <h2 className="text-sm font-semibold text-ink-soft uppercase tracking-wider mb-3">
          검토 필요{flagged.length > 0 && <span className="ml-2 normal-case text-ink-faint font-normal">({flagged.length}건)</span>}
        </h2>
        {flagged.length > 0 ? (
          <div className="bg-paper-raised border border-rule rounded-card divide-y divide-rule">
            {flagged.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink">{f.referrerName} · <span className="font-mono text-danger">{credit(f.amountCents, creditCurrency)}</span></p>
                  <p className="text-xs text-ink-faint truncate">{f.reason}</p>
                </div>
                <ResolveButton commissionId={f.id} />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState boxed message="검토할 항목이 없습니다." />
        )}
      </section>

      {/* 제휴자 목록 */}
      <section>
        <h2 className="text-sm font-semibold text-ink-soft uppercase tracking-wider mb-3">
          제휴자{affiliates.length > 0 && <span className="ml-2 normal-case text-ink-faint font-normal">({affiliates.length}명)</span>}
        </h2>
        {affiliates.length > 0 ? (
          <div className="bg-paper-raised border border-rule rounded-card overflow-hidden divide-y divide-rule">
            {affiliates.map((a) => (
              <div key={a.referrerId} className="px-5 py-4 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-4">
                <div className="min-w-0 lg:w-48">
                  <p className="text-sm text-ink truncate">{a.name}</p>
                  <p className="text-xs font-mono text-ink-faint">{a.code}</p>
                  {a.hasPayout ? (
                    <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-mark/10 text-mark border border-mark/30 whitespace-nowrap">정산계좌 ✓</span>
                  ) : (
                    <span className="inline-block mt-1 text-[10px] text-ink-faint whitespace-nowrap">정산계좌 미등록</span>
                  )}
                </div>
                <div className="flex-1 flex flex-wrap gap-x-5 gap-y-2 text-xs">
                  <Stat label="전환가능" value={credit(a.pendingEligible, creditCurrency)} tone="text-caution" />
                  <Stat label="보류" value={credit(a.pendingHeld, creditCurrency)} tone="text-ink-soft" />
                  <Stat label="지급완료" value={credit(a.paid, creditCurrency)} tone="text-ok" />
                  <Stat label="크레딧 잔액" value={credit(a.balanceCents, creditCurrency)} tone="text-mark" />
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:gap-3">
                  <ConvertButton referrerId={a.referrerId} />
                  <IssueDiscountForm userId={a.referrerId} currency={creditCurrency} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState boxed message="아직 제휴 커미션이 없습니다." />
        )}
      </section>
    </PageContainer>
  )
}

/** 제휴자 행의 소형 지표 셀(라벨 + 금액) — 라벨·값 모두 줄바꿈 없이 고정 min-width 열로 가로 정렬 */
function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="min-w-24">
      <p className="text-ink-faint whitespace-nowrap">{label}</p>
      <p className={`font-mono font-semibold tabular-nums whitespace-nowrap ${tone}`}>{value}</p>
    </div>
  )
}
