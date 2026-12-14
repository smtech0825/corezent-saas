/**
 * @파일: admin/support/[id]/CustomerInfo.tsx
 * @설명: 회원 문의 답변 화면의 「고객 정보」 상자 — 읽기 전용(2026-12-14 수정계획 5-7).
 *        주문·구독·사이트 라이선스·지니워크 키(앱 DB)를 한곳에 모아, 답변하며 다른 화면을 오가지 않게 한다.
 *        ★ 키는 앞 8자만 보이고, 정산 계좌는 넣지 않는다.
 *        지니워크 키는 앱 DB(GW_SUPABASE_*)에서 구매자 메일로 찾는다 — 직접 발급 키는 메일이 비어 있는
 *        경우가 많아 빠질 수 있으므로 화면에 그 사실을 적는다.
 *        조회가 하나 실패해도 나머지는 보여 준다(답변 화면 전체를 막지 않는다).
 */

import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatMoney } from '@/lib/money'
import { gwClient } from '@/app/admin/gw-keys/_lib/gwDb'
import { keyState, KEY_STATE_VIEW, tierPcCount } from '@/app/admin/gw-keys/_lib/keyRules'

/** 갈래마다 보여 줄 최대 줄 수 — 더 있으면 회원 상세·키 목록 링크로 */
const SHOW = 5

const ORDER_STATUS: Record<string, string> = {
  paid: '결제됨', pending: '대기 중', pending_deposit: '입금 대기', failed: '실패', refunded: '환불됨', cancelled: '취소됨',
}
const SUB_STATUS: Record<string, string> = { active: '활성', paused: '일시정지', cancelled: '취소됨', expired: '만료됨' }
const LICENSE_STATUS: Record<string, string> = { active: '활성', expired: '만료', revoked: '해지' }

/** 날짜 짧게(한국 시간) — 값이 없으면 '—' */
function fmtDate(d: string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'short', day: 'numeric' })
}

/** 키 앞 8자만 */
function maskKey(key: string | null | undefined): string {
  if (!key) return '—'
  return key.length > 8 ? `${key.slice(0, 8)}…` : key
}

/** PostgREST가 to-one 관계를 객체나 배열로 줄 수 있어 하나로 맞춘다 */
function one<T>(v: unknown): T | null {
  return ((Array.isArray(v) ? v[0] : v) ?? null) as T | null
}

/** 갈래 제목 + 내용(비었으면 「없음」) */
function Part({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-semibold text-ink-soft mb-1">{title}{typeof count === 'number' ? ` ${count}건` : ''}</p>
      {children}
    </div>
  )
}

const NONE = <p className="text-ink-faint">없음</p>
const FAILED = <p className="text-caution">불러오지 못했습니다. 새로고침해 주세요.</p>

/**
 * @컴포넌트: CustomerInfo
 * @설명: 문의한 회원의 구매·키 상태 요약 상자.
 * @매개변수: userId - 문의한 회원 id / email - 회원 메일('—'이면 키 조회 생략)
 */
export default async function CustomerInfo({ userId, email }: { userId: string; email: string }) {
  const admin = createAdminClient()
  const gw = email && email !== '—' ? gwClient() : null
  // 메일은 대소문자만 무시한 완전 일치 — 메일 안의 % _ \ 는 글자 그대로 찾게 이스케이프
  const exactEmail = email.replace(/[\\%_]/g, (m) => `\\${m}`)

  const [profileRes, ordersRes, subsRes, licRes, gwRes] = await Promise.all([
    admin.from('profiles').select('name, created_at').eq('id', userId).maybeSingle(),
    admin.from('orders')
      .select('id, amount, currency, status, created_at, product_prices(option_axis1_label, option_axis2_label, products(name))', { count: 'exact' })
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(SHOW),
    admin.from('subscriptions').select('id, status, billing_interval, current_period_end')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(SHOW),
    admin.from('licenses').select('id, serial_key, status, expires_at, products(name)')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(SHOW),
    gw
      ? gw.from('license_keys').select('id, license_key, tier, is_active, expires_at, hwid_mapping(count)')
          .ilike('buyer_email', exactEmail).order('issued_at', { ascending: false }).limit(SHOW)
      : Promise.resolve(null),
  ])

  const profile = profileRes.data as { name: string | null; created_at: string } | null
  const orders = (ordersRes.data ?? []) as Array<Record<string, unknown>>
  const subs = (subsRes.data ?? []) as Array<{ id: string; status: string; billing_interval: string | null; current_period_end: string | null }>
  const lics = (licRes.data ?? []) as Array<Record<string, unknown>>
  const keys = (gwRes?.data ?? []) as Array<{ id: number; license_key: string; tier: string | null; is_active: boolean; expires_at: string | null; hwid_mapping: { count: number }[] | null }>
  const now = new Date()

  return (
    <aside aria-label="고객 정보" className="border border-rule bg-paper-raised rounded-card p-4 text-xs space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">고객 정보</h2>
        <Link href={`/admin/users/${userId}`} className="text-pen hover:underline">회원 상세 →</Link>
      </div>

      <div>
        <p className="text-ink font-medium">{profile?.name || '이름 없음'}</p>
        <p className="text-ink-faint break-all">{email} · 가입 {fmtDate(profile?.created_at)}</p>
      </div>

      <Part title="주문" count={ordersRes.error ? undefined : (ordersRes.count ?? orders.length)}>
        {ordersRes.error ? FAILED : orders.length === 0 ? NONE : orders.map((o) => {
          const pp = one<{ option_axis1_label?: string | null; option_axis2_label?: string | null; products?: unknown }>(o.product_prices)
          const name = one<{ name?: string }>(pp?.products)?.name ?? '상품'
          const option = [pp?.option_axis1_label, pp?.option_axis2_label].filter(Boolean).join(' ')
          return (
            <Link key={o.id as string} href={`/admin/orders/${o.id as string}`} className="block py-1 -mx-1 px-1 rounded hover:bg-paper-shade">
              <span className="block text-ink">{name}{option ? ` ${option}` : ''} · {formatMoney(o.amount as number, o.currency as string | null)}</span>
              <span className="block text-ink-faint">{fmtDate(o.created_at as string)} · {ORDER_STATUS[o.status as string] ?? (o.status as string)}</span>
            </Link>
          )
        })}
      </Part>

      <Part title="구독">
        {subsRes.error ? FAILED : subs.length === 0 ? NONE : subs.map((s) => (
          <p key={s.id} className="py-0.5 text-ink">
            {s.billing_interval === 'annual' ? '연간' : s.billing_interval === 'monthly' ? '월간' : '—'} · {SUB_STATUS[s.status] ?? s.status}
            {s.current_period_end && <span className="text-ink-faint"> · 갱신일 {fmtDate(s.current_period_end)}</span>}
          </p>
        ))}
      </Part>

      <Part title="사이트 라이선스">
        {licRes.error ? FAILED : lics.length === 0 ? NONE : lics.map((l) => (
          <p key={l.id as string} className="py-0.5 text-ink">
            <span className="font-mono">{maskKey(l.serial_key as string)}</span>
            {' '}{one<{ name?: string }>(l.products)?.name ?? ''} · {LICENSE_STATUS[l.status as string] ?? (l.status as string)}
            {typeof l.expires_at === 'string' && <span className="text-ink-faint"> · 만료 {fmtDate(l.expires_at)}</span>}
          </p>
        ))}
      </Part>

      <Part title="지니워크 키 (앱)">
        {!gw ? <p className="text-ink-faint">앱 DB에 연결하지 못해 볼 수 없습니다.</p>
          : gwRes?.error ? FAILED
          : keys.length === 0 ? NONE
          : keys.map((k) => {
            const st = KEY_STATE_VIEW[keyState(k.is_active, k.expires_at, now)]
            const pcs = k.hwid_mapping?.[0]?.count ?? 0
            const limit = tierPcCount(k.tier)
            return (
              <Link key={k.id} href={`/admin/gw-keys/${k.id}`} className="flex flex-wrap items-center gap-x-2 py-1 -mx-1 px-1 rounded hover:bg-paper-shade">
                <span className="font-mono text-ink">{maskKey(k.license_key)}</span>
                <span className={`px-1.5 py-0.5 rounded ${st.cls}`}>{st.label}</span>
                <span className="text-ink-faint">등록 PC {limit !== null ? `${pcs}/${limit}대` : `${pcs}대`}{k.expires_at ? ` · 만료 ${fmtDate(k.expires_at)}` : ''}</span>
              </Link>
            )
          })}
        {gw && (
          <p className="mt-1 text-ink-faint leading-relaxed">
            메일로 찾은 결과입니다. 빠진 키가 있을 수 있습니다.{' '}
            <Link href={`/admin/gw-keys?q=${encodeURIComponent(email)}`} className="text-pen hover:underline">키 목록에서 보기 →</Link>
          </p>
        )}
      </Part>
    </aside>
  )
}
