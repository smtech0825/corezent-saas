/**
 * @파일: pricing/page.tsx
 * @설명: 요금제 페이지 — DB에서 제품 + 가격 동적 조회 후 PricingClient에 전달.
 *        카드 아래 「PC 대수별 요금」 표(기관 화면과 공용 TierPriceTable) → 기관 안내 상자 →
 *        요금 질문 목록(FAQSection) 순서 — 2026-12-14 수정계획 2-12(대표님 승인, 환불 질문은 빼기로 결정)
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildPageMetadata } from '@/lib/seo'
import PricingClient, { type PricingProduct } from './PricingClient'
import { lowestPriceRow } from '@/lib/product-pricing'
import PageBreadcrumb from '@/components/common/PageBreadcrumb'
import TierPriceTable, { buildTierRows, isAnnualTenMonths, type TierPriceRow } from '@/components/common/TierPriceTable'
import FAQSection from '@/components/sections/FAQSection'
import { renderRichHtml } from '@/lib/sanitize-html'

/**
 * 요금 화면에 보일 질문 — 관리자 FAQ(front_faqs)에 이미 게시된 것을 id로 골라 이 순서대로 보인다.
 * 답은 관리자에서 고치면 그대로 따라온다. 게시를 끄거나 지우면 여기서도 빠진다.
 * 환불 질문은 넣지 않는다(대표님 결정 2026-12-14 — 환불은 약관에만 둔다).
 */
const PRICING_FAQ_IDS = [
  '44cbc0be-81f3-407c-b2b1-008325924f1b', // AI 요금은 따로 내나요?
  'e2def2e5-ff0a-43ac-aebc-d9e79fd188b7', // 몇 대까지 쓸 수 있나요?
  'c2a7e1f0-3b1d-4f6a-9a21-38a0e00000f1', // 어떤 결제 수단을 쓸 수 있나요?
  'c2a7e1f0-3b1d-4f6a-9a21-38a0e00000f2', // 구독은 어떻게 해지하나요?
  'c2a7e1f0-3b1d-4f6a-9a21-38a0e00000f4', // 세금계산서를 받을 수 있나요?
  'c2a7e1f0-3b1d-4f6a-9a21-38a0e00000f5', // 무료 체험은 어떻게 신청하나요?
]

// 매 요청마다 서버가 다시 그리면 한 번에 1.6~2.4초를 쓴다(운영 실측).
// 관리자가 고친 내용이 늦게 보이면 안 되므로 60초로 짧게 잡는다 —
// 1분이면 편집 확인에 지장이 없고, 그 사이 들어온 방문자는 캐시를 받아 즉시 열린다.
// ★ 제휴 코드가 박히는 화면(홈·상품 상세)은 캐시하면 수수료가 잘못 붙어 제외했다.
export const revalidate = 60

export const metadata: Metadata = buildPageMetadata({
  path: '/pricing',
  title: '요금제',
  description: '간단하고 투명한 요금제. 필요한 도구를 선택하세요.',
})


export default async function PricingPage() {
  const client = createAdminClient()

  // 제품·가격 병렬 조회 — /pricing 카드는 상세 페이지로 이동만 하므로 추천인 코드는 상세 구매 바에서 해석한다.
  // 옵션 축 제목 컬럼(040)은 우선 조회 → 미적용 시 폴백(옵션 없이 기존 단독 카드로 정상 동작)
  // 조달청 등록번호(054)도 OPT_COLS에만 넣는다 — 미적용 환경에서는 BASE_COLS 폴백으로 요금 페이지가 계속 열린다
  const OPT_COLS = 'id, slug, name, category, tagline, badge_text, badge_color, pricing_features, order_index, option_axis1_name, option_axis2_name, procurement_class_number, procurement_item_number'
  const BASE_COLS = 'id, slug, name, category, tagline, badge_text, badge_color, pricing_features, order_index'
  const productsQuery = client
    .from('products')
    .select(OPT_COLS)
    .eq('is_active', true)
    .order('order_index')

  const [productsRes, pricesRes, faqRes] = await Promise.all([
    productsQuery,
    client
      .from('product_prices')
      .select('product_id, type, interval, price, checkout_url, option_axis1_label, option_axis2_label, license_tier, sort_order')
      .eq('is_active', true),
    client
      .from('front_faqs')
      .select('id, question, answer')
      .eq('is_published', true)
      .in('id', PRICING_FAQ_IDS),
  ])

  const dbProducts = productsRes.error
    ? (await client.from('products').select(BASE_COLS).eq('is_active', true).order('order_index')).data
    : productsRes.data
  // 옵션 컬럼(040)·순서 컬럼(041) best-effort — 미적용 시 단계적 폴백(옵션 유지 → 옵션 없이)
  const dbPrices = pricesRes.error
    ? await (async () => {
        const rOpt = await client
          .from('product_prices')
          .select('product_id, type, interval, price, checkout_url, option_axis1_label, option_axis2_label, license_tier')
          .eq('is_active', true)
        return rOpt.error
          ? (await client.from('product_prices').select('product_id, type, interval, price, checkout_url').eq('is_active', true)).data
          : rOpt.data
      })()
    : pricesRes.data

  // 가격을 product_id별로 그룹화 (옵션 라벨 포함)
  const priceMap = new Map<string, Array<{
    type: string; interval: string | null; price: number; checkout_url: string | null
    axis1Label: string | null; axis2Label: string | null; sortOrder: number | null
  }>>()

  for (const p of (dbPrices ?? []) as Array<Record<string, unknown>>) {
    const pid = p.product_id as string
    if (!priceMap.has(pid)) priceMap.set(pid, [])
    priceMap.get(pid)!.push({
      type: p.type as string,
      interval: (p.interval as string) ?? null,
      price: p.price as number,
      checkout_url: (p.checkout_url as string) ?? null,
      axis1Label: ((p as { option_axis1_label?: string | null }).option_axis1_label) ?? null,
      axis2Label: ((p as { option_axis2_label?: string | null }).option_axis2_label) ?? null,
      sortOrder: ((p as { sort_order?: number | null }).sort_order) ?? null,
    })
  }

  // PricingProduct 배열 조립
  const products: PricingProduct[] = ((dbProducts ?? []) as Array<Record<string, unknown>>).map((p) => {
    // 옵션 표시 순서(sort_order) 오름차순 정렬 — 이후 optionRows·기본가격 탐색이 이 순서를 따른다
    const prices = (priceMap.get(p.id as string) ?? []).slice().sort((a, b) => {
      const sa = a.sortOrder ?? 999999, sb = b.sortOrder ?? 999999
      return sa - sb
    })
    // 대표가는 '첫 행'이 아니라 '최저가 행'으로 선택(고가 티어가 대표가로 노출되던 문제 방지)
    const monthly = lowestPriceRow(prices, (pr) => pr.type === 'subscription' && pr.interval === 'monthly')
    const annual  = lowestPriceRow(prices, (pr) => pr.type === 'subscription' && pr.interval === 'annual')
    const oneTime = lowestPriceRow(prices, (pr) => pr.type === 'one_time')

    // 월간 가격: monthly 우선, 없으면 one_time
    const monthlyPrice = monthly?.price ?? oneTime?.price ?? 0
    // 연간 가격: annual 엔트리 값 (없으면 월간×12)
    const annualPrice = annual?.price ?? monthlyPrice * 12
    // 연간 결제 시 월 환산 가격
    const annualMonthlyPrice = annual ? annualPrice / 12 : monthlyPrice

    // v2 옵션 행 — 옵션 라벨이 있는 price 행들을 카드 드롭다운용 OptionRow로.
    // 라벨 없는 상품(옵션 미사용)은 optionRows가 비어 기존 단독 카드로 렌더된다.
    const optionRows = prices
      .filter((pr) => pr.axis1Label || pr.axis2Label)
      .map((pr) => ({
        axis1Label: pr.axis1Label,
        axis2Label: pr.axis2Label,
        price:      pr.price,
        checkoutUrl: pr.checkout_url ?? '#',
        suffix:     pr.type === 'one_time' ? '' : pr.interval === 'annual' ? '/년' : '/월',
      }))

    return {
      id:                   p.id as string,
      slug:                 (p.slug as string) ?? '',
      name:                 (p.name as string) ?? '',
      category:             (p.category as string) ?? 'desktop',
      tagline:              (p.tagline as string) ?? '',
      badgeText:            (p.badge_text as string) ?? null,
      badgeColor:           (p.badge_color as string) ?? 'blue',
      pricingFeatures:      ((p.pricing_features ?? []) as string[]).filter(Boolean),
      monthlyPrice,
      annualMonthlyPrice,
      annualPrice,
      monthlyCheckoutUrl:   monthly?.checkout_url ?? oneTime?.checkout_url ?? '#',
      annualCheckoutUrl:    annual?.checkout_url ?? '#',
      hasAnnualPlan:        !!annual,
      isOneTime:            !monthly && !annual && !!oneTime,
      // v2 옵션 — 축 제목(products) + 옵션 행(product_prices). 폴백 시 안전 접근.
      axis1Name:            ((p as { option_axis1_name?: string | null }).option_axis1_name) ?? null,
      axis2Name:            ((p as { option_axis2_name?: string | null }).option_axis2_name) ?? null,
      // 조달청 등록번호(054) — 폴백 시 키가 없어 undefined → 배지 미표시
      procurementClassNumber: ((p as { procurement_class_number?: string | null }).procurement_class_number) ?? null,
      procurementItemNumber:  ((p as { procurement_item_number?: string | null }).procurement_item_number) ?? null,
      optionRows,
    }
  })

  // PC 대수별 요금표 — 대수 옵션이 2가지 이상인 제품만(기관 화면과 같은 기준)
  const tierTables = ((dbProducts ?? []) as Array<Record<string, unknown>>)
    .map((p) => ({
      id: p.id as string,
      name: (p.name as string) ?? '',
      rows: buildTierRows(((dbPrices ?? []) as unknown as TierPriceRow[]).filter((r) => r.product_id === p.id)),
    }))
    .filter((t) => t.rows.length > 1)

  // 요금 질문 — PRICING_FAQ_IDS 순서대로, 답은 서버에서 안전 HTML로(클라이언트 FAQSection은 정제 불가)
  const faqById = new Map((faqRes.data ?? []).map((f) => [f.id as string, f]))
  const pricingFaqs = PRICING_FAQ_IDS.flatMap((id) => {
    const f = faqById.get(id)
    return f ? [{ id, question: f.question as string, answerHtml: renderRichHtml(f.answer as string) }] : []
  })

  return (
    <div className="theme-paper min-h-screen bg-paper font-sans text-ink">
      <PageBreadcrumb trail={[{ name: '요금제', path: '/pricing' }]} />
      <Navbar />

      <main>
        <PricingClient products={products} />

        {/* PC 대수별 요금 — 카드에는 최저가만 있어 3·5·10PC 금액을 여기서 한눈에 */}
        {tierTables.length > 0 && (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-12">
            <h2 className="font-serif font-bold text-2xl text-ink text-center">PC 대수별 요금</h2>
            <p className="mt-2 text-sm text-ink-soft text-center break-keep">
              모든 요금제는 기능이 같고, 쓸 수 있는 PC 대수만 다릅니다. VAT 포함.
            </p>
            <div className="mt-6 space-y-8">
              {tierTables.map((t) => (
                <div key={t.id}>
                  {tierTables.length > 1 && <h3 className="text-base font-bold font-serif text-ink mb-3">{t.name}</h3>}
                  <TierPriceTable rows={t.rows} />
                  {isAnnualTenMonths(t.rows) && (
                    <p className="mt-2 text-xs text-ink-faint">연간 요금은 월 요금의 10개월치입니다(2개월 무료).</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 기관 예산으로 구매하는 경로 안내 — 공공기관 담당자가 요금만 보고 이탈하지 않게 한다 */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 sm:pb-24">
          <div className="border border-rule bg-paper-raised rounded-2xl px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-ink">기관 예산으로 도입하시나요?</p>
              <p className="text-sm text-ink-soft mt-1">
                대수별 요금, 조달청 등록 정보, 견적 요청을 한 페이지에 모아두었습니다.
              </p>
            </div>
            <Link
              href="/public-sector"
              className="shrink-0 inline-flex items-center justify-center gap-1.5 bg-mark text-white text-sm font-semibold px-6 min-h-11 py-1.5 rounded-md hover:brightness-95 transition-colors"
            >
              기관 도입 안내 보기
            </Link>
          </div>
        </div>

        {/* 요금 질문 — 홈·FAQ 화면과 같은 목록 모양, 아래에 FAQ 전체 링크 */}
        {pricingFaqs.length > 0 && <FAQSection faqs={pricingFaqs} moreHref="/faq" />}
      </main>

      <Footer />
    </div>
  )
}
