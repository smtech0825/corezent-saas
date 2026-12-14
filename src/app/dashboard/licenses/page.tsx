/**
 * @파일: dashboard/licenses/page.tsx
 * @설명: 라이선스 목록 — 서버사이드 페이지네이션 (10개/페이지)
 *        구독형 라이선스는 subscription.current_period_end(갱신일)를 만료·갱신일로 표시하고,
 *        자동 갱신 중이면 「자동 갱신」, 해지 예약이면 「이용 종료」를 날짜 아래에 붙인다(곧 끊기는 것으로 오해하던 것).
 *        사용 중인 지니워크 키 아래에는 인증된 PC·남은 횟수·[PC 변경] 한 줄(PcChangeStrip, 수정계획 4-3).
 */

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { fetchManualFileUrl, MANUAL_PRODUCT_SLUG } from '@/lib/manual'
import Link from 'next/link'
import { Key, BookOpen } from 'lucide-react'
import CopyButton from '@/components/common/CopyButton'
import DownloadButton from '../billing/DownloadButton'
import Pagination from '@/components/common/Pagination'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import ChecksumList from '@/components/common/ChecksumList'
import { deriveSubStatus, type SubDisplayStatus } from '@/lib/subscription-status'
import LicenseGuide from './LicenseGuide'
import PcChangeStrip from './PcChangeStrip'
import { loadPcStatus } from './_lib/pc-status'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '내 라이선스',
}

const PAGE_SIZE = 10

export default async function LicensesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const { page: pageStr } = await searchParams
  const page = Math.max(1, parseInt(pageStr ?? '1', 10))
  const offset = (page - 1) * PAGE_SIZE

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: licenses, count } = await supabase
    .from('licenses')
    .select('id, serial_key, status, expires_at, created_at, order_id, product_id, last_downloaded_version, products(name, slug)', { count: 'exact' })
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1)

  // 구독 갱신일 조회 — order_id로 subscription.current_period_end 매핑
  const orderIds = (licenses ?? [])
    .map((l: Record<string, unknown>) => l.order_id as string | null)
    .filter((id): id is string => Boolean(id))

  const renewalMap = new Map<string, { end: string | null; interval: string | null; kind: SubDisplayStatus }>()
  if (orderIds.length > 0) {
    const { data: subs } = await supabase
      .from('subscriptions')
      .select('order_id, current_period_end, status, billing_interval, cancel_at_period_end')
      .in('order_id', orderIds)

    ;(subs ?? []).forEach((s: Record<string, unknown>) => {
      const oid = s.order_id as string | null
      if (oid) {
        renewalMap.set(oid, {
          end: (s.current_period_end as string) ?? null,
          interval: (s.billing_interval as string) ?? null,
          kind: deriveSubStatus({
            status: s.status as string,
            cancel_at_period_end: Boolean(s.cancel_at_period_end),
            current_period_end: (s.current_period_end as string) ?? null,
          }),
        })
      }
    })
  }

  // 선택 옵션 조회 — order_id → orders.product_price_id → product_prices(옵션 라벨)
  //   구매 시 고른 옵션(예: "월간 · 1PC용")을 라이선스 행에 표시하기 위함.
  const optionMap = new Map<string, string>()  // order_id → "월간 · 1PC용"
  if (orderIds.length > 0) {
    const { data: orderRows } = await supabase
      .from('orders')
      .select('id, product_prices(option_axis1_label, option_axis2_label)')
      .in('id', orderIds)

    ;(orderRows ?? []).forEach((o: Record<string, unknown>) => {
      const ppRaw = o.product_prices
      const pp = (Array.isArray(ppRaw) ? ppRaw[0] : ppRaw) as
        { option_axis1_label?: string | null; option_axis2_label?: string | null } | null
      const parts = [pp?.option_axis1_label, pp?.option_axis2_label].filter(Boolean)
      if (parts.length) optionMap.set(o.id as string, parts.join(' · '))
    })
  }

  // 최신 릴리스(설치파일) 조회 — product_id별 latest changelog의 download_urls·version
  // URL은 하드코딩하지 않고 changelogs 테이블(빌링 페이지와 동일 출처)에서 읽는다.
  const productIds = [...new Set(
    (licenses ?? [])
      .map((l: Record<string, unknown>) => l.product_id as string | null)
      .filter((id): id is string => Boolean(id)),
  )]

  const changelogMap = new Map<string, { version: string; download_urls: Record<string, string>; checksums: Record<string, string> }>()
  if (productIds.length > 0) {
    // 한 제품에 '최신'이 둘 이상 켜진 과거 데이터가 있어도 실제 최신이 잡히도록 정렬한다.
    // 오래된 것부터 받아 같은 제품을 덮어쓰면, 마지막에 남는 값이 릴리스 날짜가 가장 늦은 항목이 된다.
    const { data: changelogs } = await supabase
      .from('changelogs')
      .select('product_id, version, release_date, download_urls, checksums')
      .in('product_id', productIds)
      .eq('is_latest', true)
      .order('release_date', { ascending: true })

    ;(changelogs ?? []).forEach((c: Record<string, unknown>) => {
      changelogMap.set(c.product_id as string, {
        version:       c.version as string,
        download_urls: (c.download_urls ?? {}) as Record<string, string>,
        checksums:     (c.checksums ?? {}) as Record<string, string>,
      })
    })
  }

  const total = count ?? 0

  // 사용 중인 지니워크 키의 PC 상태(지니워크 DB) — 읽기 실패면 PC 줄만 숨는다
  const pcMap = await loadPcStatus(
    (licenses ?? [])
      .filter((l: any) => l.products?.slug === 'geniework' && l.status === 'active' && typeof l.serial_key === 'string')
      .map((l: any) => l.serial_key as string),
  )

  // 사용설명서 파일 주소 — 관리자 설정(front_settings)에서 읽는다. 설정 테이블은 일반
  // 로그인 사용자가 못 읽으므로(RLS) 서버 전용 admin 클라이언트로 읽어 값만 쓴다.
  // 비어 있으면 「사용설명서 보기」 버튼을 아예 그리지 않는다. 조회가 실패해도
  // 라이선스 화면(본 기능)은 그대로 열려야 하므로 실패는 버튼 숨김으로만 흡수한다.
  let manualUrl = ''
  try {
    manualUrl = await fetchManualFileUrl(createAdminClient())
  } catch { /* 버튼만 숨김 */ }
  // 설명서 버튼이 나올 행이 하나라도 있는지 — 다운로드 열 표시 조건에 합류
  const hasManualRow = manualUrl !== '' && (licenses ?? []).some(
    (l: any) => l.products?.slug === MANUAL_PRODUCT_SLUG,
  )

  // "다운로드" 열은 이 페이지의 라이선스 중 하나라도 릴리스(설치파일/노트) 데이터가 있거나
  // 사용설명서 버튼이 나올 행이 있을 때 표시. 전부 없으면 열 자체를 숨겨 빈 "—" 열이 남지 않게 한다.
  const showDownloadCol = hasManualRow || (licenses ?? []).some(
    (l: any) => l.product_id && changelogMap.has(l.product_id as string),
  )
  // 그리드 템플릿 — 다운로드 열 유무에 따라 컬럼 수를 바꾼다(Tailwind가 리터럴을 찾도록 전체 문자열로 기술)
  // 열: 라이선스 키(1fr) · 제품(130px) · 상태(90px) · 만료일(130px) [· 다운로드(auto)]
  const headerCols = showDownloadCol
    ? 'grid-cols-[1fr_130px_90px_130px_auto]'
    : 'grid-cols-[1fr_130px_90px_130px]'
  const rowCols = showDownloadCol
    ? 'md:grid-cols-[1fr_130px_90px_130px_auto]'
    : 'md:grid-cols-[1fr_130px_90px_130px]'

  return (
    <PageContainer variant="dashboard">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-ink font-serif">내 라이선스</h1>
        <p className="text-ink-soft text-sm mt-1">
          제품 라이선스 키를 관리하세요.
          {total > 0 && <span className="ml-2 text-ink-faint">(총 {total}개)</span>}
        </p>
      </div>

      {licenses && licenses.length > 0 ? (
        <>
          {licenses.some((l: any) => l.products?.slug === 'geniework') && <LicenseGuide />}
          <div className="bg-paper-raised border border-rule rounded-card overflow-hidden">
            {/* 테이블 헤더 */}
            <div className={`hidden md:grid ${headerCols} gap-4 px-5 py-3 border-b border-rule text-xs text-ink-faint font-medium`}>
              <span>라이선스 키</span>
              <span>제품</span>
              <span>상태</span>
              <span>만료·갱신일</span>
              {showDownloadCol && <span>다운로드</span>}
            </div>

            {/* 라이선스 목록 */}
            {licenses.map((lic: any) => {
              // 구독 갱신일 우선, 없으면 license.expires_at
              const subInfo = lic.order_id ? renewalMap.get(lic.order_id) : null
              const effectiveExpiry = subInfo?.end ?? lic.expires_at
              const optLabel = lic.order_id ? optionMap.get(lic.order_id) : undefined

              // 설치파일: product의 최신 릴리스에 download_urls가 있으면 노출
              const changelog = lic.product_id ? changelogMap.get(lic.product_id) : undefined
              const hasDownload = !!changelog && Object.values(changelog.download_urls).some(Boolean)
              const isNewVersion = !!changelog && (lic.last_downloaded_version == null || lic.last_downloaded_version !== changelog.version)

              const pc = lic.status === 'active' ? pcMap.get(lic.serial_key) : undefined

              return (
                <div key={lic.id} className="border-b border-rule last:border-0">
                <div
                  className={`grid grid-cols-1 ${rowCols} gap-2 md:gap-4 items-center px-5 py-4 hover:bg-paper-shade transition-colors`}
                >
                  {/* 시리얼 키 — 앞 8자만 표시, 전체 키는 복사 버튼으로만 */}
                  <div className="flex items-center gap-2">
                    <Key size={14} className="text-mark shrink-0 hidden md:block" />
                    <span className="font-mono text-sm text-ink tracking-wider truncate" title="복사 버튼으로 전체 키를 복사하세요">
                      {typeof lic.serial_key === 'string' && lic.serial_key.length > 8
                        ? `${lic.serial_key.slice(0, 8)}…`
                        : lic.serial_key}
                    </span>
                    <CopyButton
                      value={lic.serial_key as string}
                      title="라이선스 키 복사"
                      iconSize={13}
                      copiedIconClassName="text-ok"
                      className="p-1 text-ink-faint hover:text-mark transition-colors shrink-0"
                    />
                  </div>

                  {/* 제품명 + 선택 옵션 — 모바일에선 라벨:값 (md 이상은 그리드 컬럼) */}
                  <div className="flex justify-between items-start md:block">
                    <span className="text-xs text-ink-faint md:hidden">제품</span>
                    <div className="text-right md:text-left">
                      <span className="text-sm text-ink">{lic.products?.name ?? '—'}</span>
                      {optLabel && (
                        <span className="block text-xs text-mark mt-0.5">{optLabel}</span>
                      )}
                    </div>
                  </div>

                  {/* 상태 — 유일한 색 배지 (주기 배지는 제거해 상태만 색으로 구분) */}
                  <div className="flex justify-between items-center md:block">
                    <span className="text-xs text-ink-faint md:hidden">상태</span>
                    <LicenseStatusBadge status={lic.status} />
                  </div>

                  {/* 만료일 — 구독 갱신일 > license.expires_at > Lifetime */}
                  <div className="flex justify-between items-center md:block">
                    <span className="text-xs text-ink-faint md:hidden">만료·갱신일</span>
                    {lic.status === 'expired' ? (
                      <span className="text-sm text-ink-soft">만료</span>
                    ) : lic.status === 'revoked' || lic.status === 'cancelled' ? (
                      <span className="text-sm text-ink-soft">해지</span>
                    ) : effectiveExpiry ? (
                      <span className="text-sm text-ink-soft">
                        {new Date(effectiveExpiry).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })}
                        {subInfo?.kind === 'active' && <span className="block text-xs text-ink-faint">자동 갱신</span>}
                        {subInfo?.kind === 'cancelling' && <span className="block text-xs text-caution">이용 종료</span>}
                      </span>
                    ) : (
                      <span className="text-sm text-ink-faint">평생</span>
                    )}
                  </div>

                  {/* 다운로드 — 릴리스 데이터 또는 사용설명서 버튼이 나올 행이 있을 때 열을 렌더 */}
                  {showDownloadCol && (() => {
                    // 사용설명서 버튼 — 릴리스(변경 이력) 유무와 무관하게, 설명서 제품의 행이면 표시
                    // (릴리스를 아직 등록 안 한 상태에서도 설명서는 열려야 한다 — 검증 지적 반영)
                    const showManual = manualUrl !== '' && lic.products?.slug === MANUAL_PRODUCT_SLUG
                    return (
                    <div>
                      {(changelog || showManual) ? (
                        <div className="flex flex-col items-start gap-1">
                          {changelog && (hasDownload && lic.product_id ? (
                            <DownloadButton
                              productId={lic.product_id}
                              version={changelog.version}
                              downloadUrls={changelog.download_urls}
                              isNew={isNewVersion}
                            />
                          ) : (
                            /* 릴리스는 등록됐지만 설치파일 주소가 아직 없는 상태.
                               버튼만 조용히 사라지면 "내 화면만 안 보이나" 싶으므로 이유를 남긴다. */
                            <span className="text-[11px] text-ink-faint">설치파일 준비 중</span>
                          ))}
                          {/* 사용설명서 보기 — 다운로드(강조색 테두리)와 구분되는 회색 테두리+책 아이콘.
                              /manual 중계로 새 창에서 연다(터치 영역 44px 확보) */}
                          {showManual && (
                            <a
                              href="/manual"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 min-h-11 text-xs text-ink-soft hover:text-ink border border-rule hover:border-ink-faint px-3 rounded-lg transition-colors"
                            >
                              <BookOpen size={11} />
                              사용 설명서 보기
                            </a>
                          )}
                          {changelog && lic.products?.slug && (
                            <Link
                              href={`/changelog?product=${lic.products.slug}`}
                              className="text-[11px] text-ink-faint hover:text-ink-soft transition-colors"
                            >
                              v{changelog.version} · 릴리스 노트
                            </Link>
                          )}
                          {/* 체크섬 — 등록된 값이 있을 때만. 없으면 아무것도 그리지 않는다 */}
                          {changelog && (
                            <ChecksumList
                              checksums={changelog.checksums}
                              downloadUrls={changelog.download_urls}
                              className="mt-1 max-w-[220px]"
                            />
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-ink-faint">—</span>
                      )}
                    </div>
                    )
                  })()}
                </div>
                {pc?.usable && (
                  <PcChangeStrip licenseId={lic.id as string} keyHead={String(lic.serial_key).slice(0, 8)} status={pc} />
                )}
                </div>
              )
            })}
          </div>

          <Pagination
            page={page}
            total={total}
            pageSize={PAGE_SIZE}
            buildHref={(p) => `/dashboard/licenses?page=${p}`}
          />
        </>
      ) : (
        <EmptyState
          boxed
          icon={<Key size={22} className="text-ink-faint" />}
          message="아직 라이선스가 없습니다"
          description="제품을 구매하면 라이선스 키를 받을 수 있습니다."
          cta={{ label: '요금제 보기', href: '/pricing' }}
        />
      )}
    </PageContainer>
  )
}

function LicenseStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    active:   { label: '활성',   cls: 'text-ok bg-ok-soft border-ok/20' },
    inactive: { label: '비활성', cls: 'text-ink-soft bg-paper-shade border-rule' },
    expired:  { label: '만료',   cls: 'text-caution bg-caution-soft border-caution/20' },
    revoked:  { label: '해지',   cls: 'text-danger bg-danger-soft border-danger/20' },
  }
  const { label, cls } = map[status] ?? map.inactive
  return (
    <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${cls}`}>
      {label}
    </span>
  )
}
