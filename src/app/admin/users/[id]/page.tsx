/**
 * @파일: admin/users/[id]/page.tsx
 * @설명: 관리자 사용자 상세 — 계정·구매이력·라이선스·구독·문의·제휴를 한 화면에 통합.
 *        주문 금액은 lib/money.formatMoney(통화 최소단위 → 통화 표기), 라이선스 키는 마스킹, 없는 값은 "—".
 *        라이선스 tier는 본체 DB에 없어(제품별 외부 라이선스 DB 관리) 표시하지 않는다.
 *        역할 변경·탈퇴 처리는 이 화면에서만(목록에서 옮겨 옴 — 2026-12-14 수정계획 5-8, AccountActions).
 */

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatMoney } from '@/lib/money'
import { formatBizRegNo } from '@/lib/bizRegNo'
import PageContainer from '@/components/common/PageContainer'
import { requireAdminPage } from '@/lib/require-admin'
import { RoleChangeButton, WithdrawBox } from './AccountActions'

export const dynamic = 'force-dynamic'

export const metadata = { title: '사용자 상세' }

function fmtDate(d: string | null): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'short', day: 'numeric' })
}

/** 라이선스 키 마스킹 — 앞 8자만 */
function maskKey(key: string | null): string {
  if (!key) return '—'
  return key.length > 8 ? `${key.slice(0, 8)}…` : key
}

/**
 * @함수명: fmtCredit
 * @설명: 제휴 크레딧 표기 — 자체 계산 없이 공용 표시 함수만 씁니다.
 *        (예전에는 여기서 직접 ÷100·소수 2자리로 찍어 "9901.14 KRW"처럼
 *         다른 화면과 표기가 갈렸습니다. 환산·기호는 lib/money 한 곳에서만 합니다.)
 * @매개변수: minor - 통화 최소단위 정수 / currency - 통화 코드
 * @반환값: 통화 표기 문자열
 */
function fmtCredit(minor: number, currency: string): string {
  return formatMoney(minor, currency)
}

const ORDER_STATUS: Record<string, string> = { paid: '결제됨', pending: '대기 중', refunded: '환불됨', cancelled: '취소됨' }
const SUB_STATUS: Record<string, string> = { active: '활성', paused: '일시정지', cancelled: '취소됨', expired: '만료됨' }
const LICENSE_STATUS: Record<string, string> = { active: '활성', expired: '만료', revoked: '해지' }
const TICKET_STATUS: Record<string, string> = { open: '접수', answered: '답변됨', closed: '종료' }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_1fr] gap-3 py-2.5 border-b border-rule last:border-0">
      <span className="text-xs text-ink-faint pt-0.5">{label}</span>
      <span className="text-sm text-ink break-all">{children}</span>
    </div>
  )
}

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()
  const { id } = await params
  const admin = createAdminClient()

  const { data: profile } = await admin
    .from('profiles')
    .select('name, role, status, affiliate_code, created_at, payout_bank, payout_account_number, payout_account_holder')
    .eq('id', id)
    .single()

  if (!profile) notFound()

  const [authRes, ordersRes, licRes, subRes, ticketRes, creditRes, cfgRes, orgRes] = await Promise.all([
    admin.auth.admin.getUserById(id),
    admin.from('orders').select('id, amount, currency, status, created_at').eq('user_id', id).order('created_at', { ascending: false }),
    admin.from('licenses').select('id, serial_key, status, expires_at, products(name, slug)').eq('user_id', id).order('created_at', { ascending: false }),
    admin.from('subscriptions').select('id, status, billing_interval, current_period_end').eq('user_id', id).order('created_at', { ascending: false }),
    admin.from('support_tickets').select('id, subject, status, priority, created_at').eq('user_id', id).order('created_at', { ascending: false }),
    admin.from('store_credit_ledger').select('balance_after_cents').eq('user_id', id).order('created_at', { ascending: false }).limit(1),
    admin.from('affiliate_program_config').select('currency').limit(1).maybeSingle(),
    // 기관 정보(068) — 반드시 별도 조회. 위 profile select에 합치면 컬럼 미적용 환경에서
    // 조회가 통째로 실패해 사용자 상세가 404로 떨어진다.
    admin.from('profiles').select('org_name, org_biz_reg_no, org_contact_name, tax_invoice_email').eq('id', id).maybeSingle(),
  ])

  const email = authRes.data?.user?.email ?? '—'
  // 068 미적용이면 orgRes.error가 채워진다 — 그때는 구역을 그리지 않는다
  const org = (orgRes.error ? null : orgRes.data) as {
    org_name: string | null
    org_biz_reg_no: string | null
    org_contact_name: string | null
    tax_invoice_email: string | null
  } | null
  // 한 칸이라도 채워져 있을 때만 구역을 보여준다(개인 구매자 화면에 빈 칸을 늘리지 않는다)
  const hasOrgInfo = !!org && Object.values(org).some((v) => (v ?? '').trim() !== '')
  const orders = (ordersRes.data ?? []) as Array<{ id: string; amount: number; currency: string | null; status: string; created_at: string }>
  const licenses = (licRes.data ?? []) as unknown as Array<{ id: string; serial_key: string; status: string; expires_at: string | null; products: { name: string; slug: string } | null }>
  const subs = (subRes.data ?? []) as Array<{ id: string; status: string; billing_interval: string | null; current_period_end: string | null }>
  const tickets = (ticketRes.data ?? []) as Array<{ id: string; subject: string; status: string; priority: string; created_at: string }>
  const creditCents = (creditRes.data?.[0]?.balance_after_cents as number | undefined) ?? 0
  // 크레딧 통화 — 설정값 그대로. 없으면 빈 값으로 두고 임의 통화를 가정하지 않는다.
  const creditCurrency = ((cfgRes.data?.currency as string | undefined) ?? '').trim()

  return (
    <PageContainer variant="admin">
      <div className="max-w-3xl space-y-6">
        {/* 헤더 */}
        <div>
          {/* 탈퇴 회원은 「탈퇴 회원」 칸으로 돌아간다(2026-12-23 목록 나눔) */}
          <Link href={profile.status === 'inactive' ? '/admin/users?tab=withdrawn' : '/admin/users'} className="inline-flex items-center gap-1.5 text-sm text-ink-faint hover:text-ink transition-colors">
            <ArrowLeft size={14} /> 회원 목록
          </Link>
          <h1 className="text-2xl font-bold font-serif text-ink mt-3">{profile.name || email}</h1>
        </div>

        {/* 계정 */}
        <section className="border border-rule bg-paper-raised rounded-card p-5">
          <h2 className="text-sm font-semibold text-ink mb-2">계정</h2>
          <Row label="이메일">{email}</Row>
          <Row label="이름">{profile.name || '—'}</Row>
          <Row label="역할">
            <span className="flex items-center justify-between gap-3">
              {profile.role === 'admin' ? '관리자' : '사용자'}
              {authRes.data?.user && <RoleChangeButton userId={id} email={email} role={profile.role as string} />}
            </span>
          </Row>
          <Row label="상태">{profile.status === 'inactive' ? '비활성(탈퇴)' : '활성'}</Row>
          <Row label="가입일">{fmtDate(profile.created_at as string)}</Row>
        </section>

        {/* 구매 이력 */}
        <section className="border border-rule bg-paper-raised rounded-card p-5">
          <h2 className="text-sm font-semibold text-ink mb-2">구매 이력 ({orders.length})</h2>
          {orders.length === 0 ? (
            <p className="text-sm text-ink-faint py-2">구매 내역이 없습니다.</p>
          ) : (
            orders.map((o) => (
              <Link
                key={o.id}
                href={`/admin/orders/${o.id}`}
                className="grid grid-cols-[1fr_auto_auto] gap-3 items-center py-2.5 border-b border-rule last:border-0 hover:bg-paper-shade -mx-2 px-2 rounded transition-colors"
              >
                <span className="text-xs font-mono text-ink-soft">#{o.id.slice(0, 8).toUpperCase()}</span>
                <span className="text-sm text-ink tabular-nums">{formatMoney(o.amount, o.currency)}</span>
                <span className="text-xs text-ink-faint whitespace-nowrap">{ORDER_STATUS[o.status] ?? o.status} · {fmtDate(o.created_at)}</span>
              </Link>
            ))
          )}
        </section>

        {/* 보유 라이선스 */}
        <section className="border border-rule bg-paper-raised rounded-card p-5">
          <h2 className="text-sm font-semibold text-ink mb-2">보유 라이선스 ({licenses.length})</h2>
          {licenses.length === 0 ? (
            <p className="text-sm text-ink-faint py-2">라이선스가 없습니다.</p>
          ) : (
            licenses.map((lic) => (
              <div key={lic.id} className="grid grid-cols-[130px_1fr] gap-3 py-2.5 border-b border-rule last:border-0">
                {/* 지니워크 키는 앱 DB 화면(개인 라이선스)으로 연결 — 키 앞 8자로 거른다(전체 키는 주소에 싣지 않음) */}
                {lic.products?.slug === 'geniework' && lic.serial_key ? (
                  <Link href={`/admin/gw-keys?q=${encodeURIComponent(lic.serial_key.slice(0, 8))}`} title="개인 라이선스(앱 DB)에서 이 키 보기" className="text-xs text-pen pt-0.5 font-mono underline underline-offset-2 hover:text-pen-dark">{maskKey(lic.serial_key)}</Link>
                ) : (
                  <span className="text-xs text-ink-faint pt-0.5 font-mono">{maskKey(lic.serial_key)}</span>
                )}
                <span className="text-sm text-ink">
                  {lic.products?.name ?? '—'}
                  <span className="text-ink-faint ml-2 text-xs">{LICENSE_STATUS[lic.status] ?? lic.status}</span>
                  {lic.expires_at && <span className="text-ink-faint ml-2 text-xs">· 만료 {fmtDate(lic.expires_at)}</span>}
                </span>
              </div>
            ))
          )}
        </section>

        {/* 구독 */}
        {subs.length > 0 && (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-2">구독 ({subs.length})</h2>
            {subs.map((s) => (
              <Row key={s.id} label={SUB_STATUS[s.status] ?? s.status}>
                {s.billing_interval === 'annual' ? '연간' : s.billing_interval === 'monthly' ? '월간' : '—'}
                {s.current_period_end && <span className="text-ink-faint ml-2 text-xs">· 갱신일 {fmtDate(s.current_period_end)}</span>}
              </Row>
            ))}
          </section>
        )}

        {/* 문의 */}
        {tickets.length > 0 && (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-2">문의 ({tickets.length})</h2>
            {tickets.map((t) => (
              <div key={t.id} className="grid grid-cols-[1fr_auto] gap-3 items-center py-2.5 border-b border-rule last:border-0">
                <span className="text-sm text-ink truncate">{t.subject}</span>
                <span className="text-xs text-ink-faint whitespace-nowrap">{TICKET_STATUS[t.status] ?? t.status} · {fmtDate(t.created_at)}</span>
              </div>
            ))}
          </section>
        )}

        {/* 제휴 (참여자만) */}
        {profile.affiliate_code && (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-2">제휴</h2>
            <Row label="추천 코드"><span className="font-mono">{profile.affiliate_code as string}</span></Row>
            <Row label="크레딧 잔액">{fmtCredit(creditCents, creditCurrency)}</Row>
          </section>
        )}

        {/* 기관 정보 (회원이 설정에 저장한 값) — 세금계산서 발행 때 보는 자리.
            ⚠️ 주문에 확정된 값(orders.org_*)과 다를 수 있다. 주문 상세 쪽이 그 주문의 정본이다. */}
        {hasOrgInfo && (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-2">기관 정보 · 세금계산서</h2>
            <Row label="기관·회사명">{org?.org_name || '—'}</Row>
            <Row label="사업자등록번호">
              <span className="font-mono">{formatBizRegNo(org?.org_biz_reg_no) || '—'}</span>
            </Row>
            <Row label="담당자">{org?.org_contact_name || '—'}</Row>
            <Row label="계산서 수신 이메일">{org?.tax_invoice_email || '—'}</Row>
            <p className="text-xs text-ink-faint mt-3">
              회원이 설정에 저장해 둔 값입니다. 주문마다 확정된 기관 정보는 주문 상세에서 따로 관리합니다.
            </p>
          </section>
        )}

        {/* 정산 계좌 (등록 시) — 지급 대조용 전체 표시 */}
        {profile.payout_account_number && (
          <section className="border border-rule bg-paper-raised rounded-card p-5">
            <h2 className="text-sm font-semibold text-ink mb-2">정산 계좌</h2>
            <Row label="은행">{(profile.payout_bank as string) || '—'}</Row>
            <Row label="계좌번호"><span className="font-mono">{profile.payout_account_number as string}</span></Row>
            <Row label="예금주">{(profile.payout_account_holder as string) || '—'}</Row>
          </section>
        )}

        {/* 회원 탈퇴 처리 — 맨 아래, 이미 탈퇴한 회원은 그리지 않는다 */}
        {profile.status !== 'inactive' && <WithdrawBox userId={id} email={email} />}
      </div>
    </PageContainer>
  )
}
