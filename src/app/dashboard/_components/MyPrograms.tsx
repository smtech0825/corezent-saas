/**
 * @컴포넌트: MyPrograms
 * @설명: 대시보드 첫 화면 「내 프로그램」 상자(서버 컴포넌트) — 2026-12-14 수정계획 4-1(1단계, 대표님 승인 시안).
 *        제품마다 머리(설치 파일 받기 · 설명서 · 업데이트 내역)를 한 번 두고, 그 아래 키마다 한 줄
 *        (옵션 · 상태 · 날짜 · 키 복사). 입금 대기 주문도 같은 상자에 줄로 보인다.
 *        예전 숫자 카드 3장과 위쪽 안내 띠 3종(구매 없음 · 입금 대기 · 쓸 수 있는 키 없음)을 대신한다.
 *        ★ 본체 DB만 읽는다 — 기관 키 · 체험 키(지니워크 DB)는 2단계(별도 승인)라 여기 안 나온다.
 *        만료된 키에도 설치 파일 받기를 그대로 둔다(대표님 결정 — 다운로드 화면도 로그인 회원 누구에게나 준다).
 */

import Link from 'next/link'
import { BookOpen } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { deriveSubStatus, type SubDisplayStatus } from '@/lib/subscription-status'
import { formatMoney } from '@/lib/money'
import { fetchManualFileUrl, MANUAL_PRODUCT_SLUG } from '@/lib/manual'
import { DOWNLOAD_PRODUCT_SLUG } from '@/lib/products'
import CopyButton from '@/components/common/CopyButton'
import TrialApplyButton from '@/components/common/TrialApplyButton'
import Button from '@/components/ui/Button'
import DownloadButton from '../billing/DownloadButton'

const MAX_ROWS = 5

/** 제품 한 줄(머리) */
interface ProductHead { id: string; name: string; slug: string }
/** 최신 릴리스 */
interface Release { version: string; releaseDate: string | null; urls: Record<string, string> }
/** 키 한 줄 또는 입금 대기 한 줄 */
interface Row {
  key: string
  productId: string
  option: string
  badge: { text: string; tone: 'ok' | 'caution' | 'off' | 'danger' }
  line: string
  serial?: string
  dim?: boolean
  action?: { text: string; href: string; button?: boolean }
}

const TONE: Record<Row['badge']['tone'], string> = {
  ok: 'text-ok bg-ok-soft border-ok/20',
  caution: 'text-caution bg-caution-soft border-caution/20',
  off: 'text-ink-soft bg-paper-shade border-rule',
  danger: 'text-danger bg-danger-soft border-danger/20',
}

/** 한국 날짜 — 「2027년 1월 14일」 */
function kDate(d: string | null | undefined): string {
  if (!d) return ''
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' })
}

/** PostgREST 조인이 객체 또는 배열로 오는 것을 하나로 */
function one<T>(v: unknown): T | null {
  return (Array.isArray(v) ? v[0] : v) as T | null
}

/** 옵션 라벨 — 「월간 · 1PC용」 */
function optionLabel(pp: { option_axis1_label?: string | null; option_axis2_label?: string | null } | null): string {
  return [pp?.option_axis1_label, pp?.option_axis2_label].filter(Boolean).join(' · ')
}

/**
 * @함수명: keyRow
 * @설명: 라이선스 한 개를 상태별 한 줄로 바꿉니다(사용 중 · 해지 예약 · 일시 정지 · 만료 · 해지).
 * @매개변수: lic - 라이선스 행 / sub - 그 주문의 구독(없으면 null) / option - 옵션 라벨
 * @반환값: 화면 한 줄
 */
function keyRow(
  lic: { id: string; serial_key: string; status: string; expires_at: string | null; product_id: string },
  sub: { kind: SubDisplayStatus; end: string | null } | null,
  option: string,
): Row {
  const base = { key: lic.id, productId: lic.product_id, option: option || '라이선스', serial: lic.serial_key }
  if (lic.status === 'expired') {
    const end = kDate(lic.expires_at)
    return { ...base, badge: { text: '만료', tone: 'off' }, line: end ? `${end}에 끝났습니다` : '사용 기간이 끝났습니다', dim: true,
      action: { text: '다시 구독하기', href: '/pricing', button: true } }
  }
  if (lic.status !== 'active') {
    return { ...base, badge: { text: '해지', tone: 'danger' }, line: '이 키는 더 이상 쓸 수 없습니다.', dim: true,
      action: { text: '문의하기', href: '/dashboard/support' } }
  }
  if (sub?.kind === 'cancelling') {
    return { ...base, badge: { text: '해지 예약', tone: 'caution' }, line: `${kDate(sub.end)}까지 사용 · 다음 결제 없음` }
  }
  if (sub?.kind === 'paused') {
    return { ...base, badge: { text: '일시 정지', tone: 'caution' }, line: '구독 결제가 일시 정지되어 있습니다' }
  }
  if (sub?.kind === 'active' && sub.end) {
    return { ...base, badge: { text: '사용 중', tone: 'ok' }, line: `다음 자동 결제 ${kDate(sub.end)}` }
  }
  const until = kDate(lic.expires_at)
  return { ...base, badge: { text: '사용 중', tone: 'ok' }, line: until ? `${until}까지` : '사용 기한 없음' }
}

/** 내 프로그램 상자 */
export default async function MyPrograms({ userId }: { userId: string }) {
  const supabase = await createClient()

  const [{ data: licData }, { data: pendData }, { count: paidCount }] = await Promise.all([
    supabase.from('licenses')
      .select('id, serial_key, status, expires_at, order_id, product_id, last_downloaded_version, created_at, products(name, slug)')
      .eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('orders')
      .select('id, amount, currency, deposit_expires_at, product_prices(option_axis1_label, option_axis2_label, products(id, name, slug))')
      .eq('user_id', userId).eq('status', 'pending_deposit').order('created_at', { ascending: false }),
    supabase.from('orders').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'paid'),
  ])
  const licenses = (licData ?? []) as unknown as Array<{
    id: string; serial_key: string; status: string; expires_at: string | null; order_id: string | null
    product_id: string; last_downloaded_version: string | null; products: unknown
  }>
  const pending = (pendData ?? []) as unknown as Array<{
    id: string; amount: number; currency: string; deposit_expires_at: string | null; product_prices: unknown
  }>

  // 구독(다음 결제일 · 해지 예약)과 옵션 라벨 — 라이선스의 주문으로 짝을 맞춘다
  const orderIds = licenses.map((l) => l.order_id).filter((v): v is string => Boolean(v))
  const subMap = new Map<string, { kind: SubDisplayStatus; end: string | null }>()
  const optMap = new Map<string, string>()
  if (orderIds.length > 0) {
    const [{ data: subs }, { data: ords }] = await Promise.all([
      supabase.from('subscriptions').select('order_id, status, cancel_at_period_end, current_period_end').in('order_id', orderIds),
      supabase.from('orders').select('id, product_prices(option_axis1_label, option_axis2_label)').in('id', orderIds),
    ])
    for (const s of subs ?? []) {
      subMap.set(s.order_id as string, { kind: deriveSubStatus(s), end: (s.current_period_end as string) ?? null })
    }
    for (const o of ords ?? []) optMap.set(o.id as string, optionLabel(one(o.product_prices)))
  }

  // 제품 머리 — 키 · 입금 대기에 나온 제품, 하나도 없으면 대표 제품(지니워크)
  const heads = new Map<string, ProductHead>()
  for (const l of licenses) {
    const p = one<{ name: string; slug: string }>(l.products)
    if (p && !heads.has(l.product_id)) heads.set(l.product_id, { id: l.product_id, name: p.name, slug: p.slug })
  }
  const pendingRows: Row[] = pending.map((o) => {
    const pp = one<{ option_axis1_label?: string | null; option_axis2_label?: string | null; products: unknown }>(o.product_prices)
    const p = one<{ id: string; name: string; slug: string }>(pp?.products)
    if (p && !heads.has(p.id)) heads.set(p.id, { id: p.id, name: p.name, slug: p.slug })
    const overdue = o.deposit_expires_at ? new Date(o.deposit_expires_at) < new Date() : false
    return {
      key: o.id, productId: p?.id ?? '', option: optionLabel(pp) || '주문',
      badge: { text: '입금 대기', tone: 'caution' },
      line: `${formatMoney(o.amount, o.currency)} · 입금 기한 ${kDate(o.deposit_expires_at)}${overdue ? ' (지남)' : ''}\n입금이 확인되면 여기에 키가 나옵니다.`,
      action: { text: '입금 계좌 보기', href: '/dashboard/billing' },
    }
  })
  if (heads.size === 0) {
    const { data: p } = await supabase.from('products').select('id, name, slug').eq('slug', DOWNLOAD_PRODUCT_SLUG).maybeSingle()
    if (p) heads.set(p.id as string, { id: p.id as string, name: p.name as string, slug: p.slug as string })
  }

  // 최신 릴리스 — 한 제품에 '최신'이 둘 켜진 옛 데이터가 있어도 날짜가 가장 늦은 것이 남게 오래된 것부터 덮어쓴다
  const releases = new Map<string, Release>()
  if (heads.size > 0) {
    const { data: logs } = await supabase.from('changelogs')
      .select('product_id, version, release_date, download_urls')
      .in('product_id', [...heads.keys()]).eq('is_latest', true).order('release_date', { ascending: true })
    for (const c of logs ?? []) {
      releases.set(c.product_id as string, {
        version: c.version as string, releaseDate: (c.release_date as string) ?? null,
        urls: (c.download_urls ?? {}) as Record<string, string>,
      })
    }
  }

  let manualUrl = ''
  try { manualUrl = await fetchManualFileUrl(createAdminClient()) } catch { /* 설명서 버튼만 숨김 */ }

  // 줄 순서: 입금 대기 → 쓸 수 있는 키 → 나머지(만료 · 해지). 많으면 앞의 몇 줄만
  const keyRows = licenses.map((l) => keyRow(l, l.order_id ? subMap.get(l.order_id) ?? null : null, l.order_id ? optMap.get(l.order_id) ?? '' : ''))
  const usable = keyRows.filter((r) => !r.dim)
  const rest = keyRows.filter((r) => r.dim)
  const allRows = [...pendingRows, ...usable, ...rest]
  const hidden = Math.max(0, allRows.length - MAX_ROWS)

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-ink">내 프로그램</h2>
        {licenses.length > 0 && <Link href="/dashboard/licenses" className="text-xs text-mark hover:underline">전체 보기</Link>}
      </div>
      <section className="bg-paper-raised border border-rule rounded-card overflow-hidden divide-y divide-rule">
        {[...heads.values()].map((h) => {
          const rel = releases.get(h.id)
          const hasFile = !!rel && Object.values(rel.urls).some(Boolean)
          const rows = allRows.slice(0, MAX_ROWS).filter((r) => r.productId === h.id || (heads.size === 1 && r.productId === ''))
          const isNew = !!rel && licenses.some((l) => l.product_id === h.id && l.last_downloaded_version !== rel.version)
          return (
            <div key={h.id}>
              <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-ink">{h.name.split(':')[0].trim() || h.name}</h3>
                  {rel && (
                    <p className="text-xs text-ink-faint mt-0.5">
                      {rel.urls.windows ? 'Windows PC용 · ' : ''}최신판 {rel.version}{rel.releaseDate ? ` (${kDate(rel.releaseDate)})` : ''}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasFile && rel && (
                    <DownloadButton
                      productId={h.id} version={rel.version} downloadUrls={rel.urls} isNew={isNew}
                      label="설치 파일 받기" iconSize={14}
                      className="relative inline-flex items-center gap-1.5 bg-mark text-white text-sm font-semibold px-4 py-2 rounded-lg hover:brightness-95 transition-colors disabled:opacity-50"
                    />
                  )}
                  {manualUrl && h.slug === MANUAL_PRODUCT_SLUG && (
                    <a href="/manual" target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm text-ink-soft border border-rule px-3 py-2 rounded-lg hover:text-ink transition-colors">
                      <BookOpen size={14} aria-hidden="true" />설명서
                    </a>
                  )}
                  <Link href={`/changelog?product=${h.slug}`} className="text-sm text-mark px-2 py-2 hover:underline">업데이트 내역</Link>
                </div>
              </div>

              {rows.length > 0 ? (
                <ul className="divide-y divide-rule border-t border-rule">
                  {rows.map((r) => (
                    <li key={r.key} className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
                      <div className="min-w-0 sm:w-64 shrink-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-ink">{r.option}</span>
                          <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border shrink-0 ${TONE[r.badge.tone]}`}>{r.badge.text}</span>
                        </div>
                        <p className="text-xs text-ink-soft mt-1 leading-relaxed whitespace-pre-line">{r.line}</p>
                        {r.action && (
                          <Link href={r.action.href}
                            className={r.action.button
                              ? 'inline-flex items-center mt-2 text-xs font-medium text-mark border border-mark/40 hover:border-mark/60 px-3 py-1.5 rounded-lg transition-colors'
                              : 'inline-block mt-2 text-xs text-mark underline underline-offset-2'}>
                            {r.action.text}
                          </Link>
                        )}
                      </div>
                      {r.serial && (
                        <div className={`flex items-center gap-2 min-w-0 flex-1 ${r.dim ? 'opacity-60' : ''}`}>
                          {/* 키는 앞 8자만 보이고 전체는 복사로만 — 라이선스 화면과 같은 규칙(화면 공유 · 어깨 너머 노출 방지) */}
                          <code className="font-mono text-sm text-ink bg-paper border border-rule rounded-lg px-3 py-2 truncate min-w-0" title="복사 버튼으로 전체 키를 복사하세요">
                            {r.serial.length > 8 ? `${r.serial.slice(0, 8)}…` : r.serial}
                          </code>
                          <CopyButton
                            value={r.serial} title="라이선스 키 복사" iconSize={13}
                            labels={{ idle: '복사', copied: '복사됨' }} copiedIconClassName="text-ok"
                            className="inline-flex items-center gap-1 text-xs text-ink-soft border border-rule rounded-lg px-3 py-2 shrink-0 hover:text-ink transition-colors"
                          />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : heads.size === 1 ? (
                <EmptyRow hasPaid={(paidCount ?? 0) > 0} />
              ) : null}
            </div>
          )
        })}
        {hidden > 0 && (
          <Link href="/dashboard/licenses" className="block px-5 sm:px-6 py-3 text-sm text-mark hover:underline">
            나머지 {hidden}개는 라이선스 화면에서 보기
          </Link>
        )}
      </section>
    </div>
  )
}

/**
 * @함수명: EmptyRow
 * @설명: 이 계정에 키도 입금 대기도 없을 때의 한 줄. 결제한 적이 있으면 「구매한 키가 없다」 대신
 *        메일로 받은 키를 쓰라는 안내와 문의하기를 보인다(옛 계좌이체 주문처럼 본체 DB에 키가 없는 경우).
 */
function EmptyRow({ hasPaid }: { hasPaid: boolean }) {
  return (
    <div className="p-5 sm:px-6 border-t border-rule">
      <p className="text-sm text-ink">{hasPaid ? '이 화면에 나올 키가 없습니다.' : '아직 이 계정으로 구매한 키가 없습니다.'}</p>
      <p className="text-xs text-ink-soft mt-1 leading-relaxed">
        {hasPaid
          ? '메일로 받으신 키를 지니워크에 그대로 넣으시면 됩니다. 키를 받지 못하셨으면 고객지원에 알려 주세요.'
          : '기관에서 받은 키나 무료 체험 키는 여기 나오지 않습니다. 메일로 받은 키를 지니워크에 그대로 넣으시면 됩니다.'}
      </p>
      <div className="flex flex-wrap gap-2 mt-3">
        {hasPaid ? (
          <Button href="/dashboard/support" variant="outline" size="md">문의하기</Button>
        ) : (
          <>
            <Button href="/pricing" variant="outline" size="md">요금 보기</Button>
            <TrialApplyButton placement="dashboard" />
          </>
        )}
      </div>
    </div>
  )
}
