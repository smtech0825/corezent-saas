import type { Metadata } from 'next'
import lazy from 'next/dynamic'
import { createAdminClient } from '@/lib/supabase/admin'
import { renderRichHtml } from '@/lib/sanitize-html'
import { buildPageMetadata } from '@/lib/seo'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
// Hero는 즉시 표시 필요 — 정적 import 유지
import HeroSection from '@/components/sections/HeroSection'
// 첫 화면 바로 아래 믿을 근거 띠(수정계획 2-11) — 작아서 Hero와 함께 정적 import
import TrustStrip from '@/components/sections/TrustStrip'
// 타입만 import (런타임 코드 없음)
import type { PricingSectionProduct } from '@/components/sections/PricingSection'
import { lowestPriceRow } from '@/lib/product-pricing'
import { fetchHomeFeaturedSlug, filterHomeFeatured } from '@/lib/home-featured'
import { JsonLd, organizationJsonLd, websiteJsonLd } from '@/lib/jsonld'

// Below-fold 섹션 — 별도 JS 청크로 분리 (초기 번들 절감)
const ProductSection      = lazy(() => import('@/components/sections/ProductSection'))
const HowItWorksSection   = lazy(() => import('@/components/sections/HowItWorksSection'))
const FeaturesSection     = lazy(() => import('@/components/sections/FeaturesSection'))
const PricingSection      = lazy(() => import('@/components/sections/PricingSection'))
const TestimonialsSection = lazy(() => import('@/components/sections/TestimonialsSection'))
const FAQSection          = lazy(() => import('@/components/sections/FAQSection'))
const CTASection          = lazy(() => import('@/components/sections/CTASection'))

// 관리자가 고친 내용이 1분 안에 보이도록 짧게 잡는다. 그 사이 방문자는 캐시를 받아 즉시 열린다.
// 제휴 코드를 빼서 방문자별 내용이 없어졌기에 캐시할 수 있게 됐다(위 주석 참조).
export const revalidate = 60

/**
 * @함수명: generateMetadata
 * @설명: 홈 메타데이터 — 관리자 SEO 설정(front_settings)의 제목·설명을 그대로 사용합니다.
 *        루트 레이아웃(generateMetadata)과 같은 출처라, 관리자에서 바꾸면 홈에도 즉시 반영됩니다.
 * @반환값: canonical·OG를 포함한 Metadata 객체 (DB 조회 실패 시 아래 기본값)
 */
export async function generateMetadata(): Promise<Metadata> {
  let title = 'CoreZent — 일을 더 쉽게 만드는 소프트웨어'
  let description =
    'CoreZent는 AI 자동화 도구부터 생산성 앱까지, 정성껏 만든 소프트웨어를 직접 제작하고 판매합니다. 간편한 요금제와 즉시 활성화.'
  try {
    const { data: rows } = await createAdminClient()
      .from('front_settings')
      .select('key, value')
      .in('key', ['seo_meta_title', 'seo_meta_description'])
    const map = new Map((rows ?? []).map((r) => [r.key, r.value ?? '']))
    title = map.get('seo_meta_title') || title
    description = map.get('seo_meta_description') || description
  } catch {
    // DB 조회 실패 시 위 기본값 사용 (레이아웃과 동일한 폴백 문구)
  }
  return {
    ...buildPageMetadata({ path: '/', title, description }),
    // 홈은 제목 자체가 브랜드라 template('%s | CoreZent')을 붙이지 않도록 absolute 사용
    title: { absolute: title },
  }
}

// 섹션 기본 설정 (DB에 없을 경우 fallback)
const defaultSections = [
  { name: 'hero',         is_visible: true, order_index: 0 },
  // 믿을 근거 띠 — DB에 행이 없으면 Hero 바로 다음(같은 0, 정렬이 배열 순서를 지킨다)
  { name: 'trust',        is_visible: true, order_index: 0 },
  { name: 'product',      is_visible: true, order_index: 1 },
  { name: 'how_it_works', is_visible: true, order_index: 2 },
  { name: 'features',     is_visible: true, order_index: 3 },
  { name: 'pricing',      is_visible: true, order_index: 4 },
  { name: 'testimonials', is_visible: true, order_index: 5 },
  { name: 'faq',          is_visible: true, order_index: 6 },
  { name: 'cta',          is_visible: true, order_index: 7 },
]

// 홈 요금 섹션 상품 조회 컬럼 — 조달청 등록번호(054)는 우선 조회하고, 미적용이면 BASE로 폴백한다.
// 폴백이 없으면 054 미적용 시 조회가 실패해 요금 섹션이 오류 없이 통째로 사라진다(다른 페이지와 동일 방식).
const PRICING_OPT_COLS =
  'name, slug, badge_text, badge_color, pricing_features, procurement_class_number, procurement_item_number, product_prices(type, interval, price, checkout_url, is_active)'
const PRICING_BASE_COLS =
  'name, slug, badge_text, badge_color, pricing_features, product_prices(type, interval, price, checkout_url, is_active)'

export default async function HomePage() {
  const client = createAdminClient()

  // 병렬로 모든 DB 데이터 조회
  const [sectionsRes, featuresRes, testimonialsRes, faqsRes, contentRes, stepsRes, pricingRes, homeFeaturedSlug, orgRes] = await Promise.all([
    client.from('front_sections').select('name, is_visible, order_index').order('order_index'),
    client.from('front_features').select('id, icon, tag, title, description').eq('is_published', true).order('order_index'),
    client.from('front_interviews').select('id, quote, author_name, author_title, author_avatar, rating').eq('is_published', true),
    client.from('front_faqs').select('id, question, answer').eq('is_published', true).order('order_index'),
    client.from('front_content').select('key, value'),
    client.from('front_steps').select('id, icon, title, description').eq('is_published', true).order('order_index'),
    client
      .from('products')
      .select(PRICING_OPT_COLS)
      .eq('is_active', true)
      .order('order_index'),
    // 홈 대표 제품 slug(관리자 설정, 기본 geniework) — 홈에만 적용
    fetchHomeFeaturedSlug(client),
    // 구조화 데이터(Organization)용 상호·연락처 — 관리자 설정을 그대로 쓴다(중복 입력 없음)
    client.from('front_settings').select('key, value')
      .in('key', ['site_name', 'support_email', 'company_name', 'company_phone', 'company_address']),
  ])

  // DB 섹션과 기본값 병합 후 order_index 기준 정렬
  const dbMap = new Map((sectionsRes.data ?? []).map((s) => [s.name, s]))
  const sections = defaultSections
    .map((def) => ({ ...def, ...(dbMap.get(def.name) ?? {}) }))
    .sort((a, b) => a.order_index - b.order_index)

  const features     = featuresRes.data ?? []
  const testimonials = testimonialsRes.data ?? []
  // FAQ 답변은 서버에서 안전 HTML로 정제(클라이언트 FAQSection은 sanitize 불가)
  const faqs         = (faqsRes.data ?? []).map((f) => ({
    id: f.id,
    question: f.question,
    answerHtml: renderRichHtml(f.answer),
  }))
  const steps        = stepsRes.data ?? []

  // 전체 활성 상품 기반 랜딩 Pricing 섹션 데이터 빌드
  type PriceRow = { type: string; interval: string | null; price: number; checkout_url: string | null; is_active: boolean }
  // 054 미적용이면 조달번호 없이 다시 조회 — 요금 섹션이 통째로 사라지는 것을 막는다
  const pricingRows = pricingRes.error
    ? (await client.from('products').select(PRICING_BASE_COLS).eq('is_active', true).order('order_index')).data
    : pricingRes.data
  const allPricingProducts: PricingSectionProduct[] = ((pricingRows ?? []) as Record<string, unknown>[]).map((pricingRaw) => {
    const prices = ((pricingRaw.product_prices ?? []) as PriceRow[]).filter((pr) => pr.is_active)
    // 대표가는 '첫 행'이 아니라 '최저가 행'으로 선택(고가 티어가 대표가로 노출되던 문제 방지)
    const monthly  = lowestPriceRow(prices, (pr) => pr.type === 'subscription' && pr.interval === 'monthly')
    const annual   = lowestPriceRow(prices, (pr) => pr.type === 'subscription' && pr.interval === 'annual')
    const oneTime  = lowestPriceRow(prices, (pr) => pr.type === 'one_time')
    const monthlyPrice = monthly?.price ?? 0
    const annualPrice  = annual?.price ?? 0
    // 옵션 상품 판별(레이블 컬럼 없이): 동일 (type,interval) 조합이 2건 이상이면 옵션 상품(예: PC수별 월간 다수).
    // 옵션 상품은 대표가만 노출하고 실제 조합 선택·구매는 상세 페이지(구매 바)로 보낸다.
    const groupCounts = new Map<string, number>()
    for (const pr of prices) {
      const k = `${pr.type}|${pr.interval ?? ''}`
      groupCounts.set(k, (groupCounts.get(k) ?? 0) + 1)
    }
    const hasOptions = Array.from(groupCounts.values()).some((n) => n >= 2)
    return {
      name:               pricingRaw.name as string,
      slug:               (pricingRaw.slug as string) ?? '',
      badgeText:          (pricingRaw.badge_text as string) ?? null,
      badgeColor:         (pricingRaw.badge_color as string) ?? 'blue',
      pricingFeatures:    ((pricingRaw.pricing_features ?? []) as string[]).filter(Boolean),
      monthlyPrice,
      annualPrice,
      annualMonthlyPrice: annual ? annualPrice / 12 : monthlyPrice,
      monthlyCheckoutUrl: monthly?.checkout_url ?? oneTime?.checkout_url ?? '#',
      annualCheckoutUrl:  annual?.checkout_url ?? '#',
      hasAnnualPlan:      !!annual,
      isOneTime:          !monthly && !annual && !!oneTime,
      oneTimeCheckoutUrl: oneTime?.checkout_url ?? '#',
      hasOptions,
      // 조달청 등록번호(054) — 비면 카드에 배지를 그리지 않는다
      procurementClassNumber: ((pricingRaw as { procurement_class_number?: string | null }).procurement_class_number) ?? null,
      procurementItemNumber:  ((pricingRaw as { procurement_item_number?: string | null }).procurement_item_number) ?? null,
    }
  })

  // 홈 대표 제품만 남긴다(관리자 설정 home_featured_product) — 일치하는 활성 상품이
  // 없으면 거르지 않고 전체 표시(폴백). 이 필터는 홈 요금 섹션에만 적용된다.
  const { rows: featuredProducts, matched: homeFiltered } = filterHomeFeatured(allPricingProducts, homeFeaturedSlug)

  // front_content key-value 맵 생성
  const contentMap = Object.fromEntries((contentRes.data ?? []).map((c) => [c.key, c.value]))

  // 검색엔진용 구조화 데이터 — 조직·사이트 정보는 사이트 전체에서 홈에만 한 번 넣는다.
  // 값이 빈 항목은 lib/jsonld가 알아서 빼므로, 관리자 설정이 비어 있어도 오류가 나지 않는다.
  const orgMap = new Map((orgRes.data ?? []).map((r) => [r.key, r.value ?? '']))
  const siteName = orgMap.get('company_name') || orgMap.get('site_name') || 'CoreZent'
  const siteJsonLd = [
    organizationJsonLd({
      name: siteName,
      email: orgMap.get('support_email'),
      phone: orgMap.get('company_phone'),
      address: orgMap.get('company_address'),
    }),
    websiteJsonLd(orgMap.get('site_name') || siteName),
  ]

  const heroContent = {
    badge:     contentMap['hero_badge']     || null,
    headline1: contentMap['hero_headline1'] || null,
    headline2: contentMap['hero_headline2'] || null,
    subtext:   contentMap['hero_subtext']   || null,
    cta1_text: contentMap['hero_cta1_text'] || null,
    cta1_href: contentMap['hero_cta1_href'] || null,
    cta2_text: contentMap['hero_cta2_text'] || null,
    cta2_href: contentMap['hero_cta2_href'] || null,
  }

  const ctaContent = {
    eyebrow:   contentMap['cta_eyebrow']   || null,
    headline:  contentMap['cta_headline']  || null,
    subtext:   contentMap['cta_subtext']   || null,
    btn1_text: contentMap['cta_btn1_text'] || null,
    btn1_href: contentMap['cta_btn1_href'] || null,
    btn2_text: contentMap['cta_btn2_text'] || null,
    btn2_href: contentMap['cta_btn2_href'] || null,
    footnote:  contentMap['cta_footnote']  || null,
  }

  // 보이는 섹션 순서 — Hero 바로 다음이 믿을 근거 상자면 Hero 맨 아래 가로줄을 뺀다(상자 위에 화면 끝까지 가는 선이 남지 않게)
  const visibleSections = sections.filter((s) => s.is_visible)
  const heroIdx = visibleSections.findIndex((s) => s.name === 'hero')
  const trustRightAfterHero = heroIdx >= 0 && visibleSections[heroIdx + 1]?.name === 'trust'

  // 섹션 이름 → 컴포넌트 매핑
  const sectionMap: Record<string, React.ReactNode> = {
    hero:         <HeroSection content={heroContent} noBottomRule={trustRightAfterHero} />,
    // 조달청 번호는 홈 대표 제품 것을 우선, 없으면 번호가 있는 아무 활성 상품 것(상품 배지와 같은 출처)
    trust:        <TrustStrip procurementItemNo={
      featuredProducts.find((p) => p.procurementItemNumber)?.procurementItemNumber
      ?? allPricingProducts.find((p) => p.procurementItemNumber)?.procurementItemNumber
      ?? null
    } />,
    product:      <ProductSection />,
    how_it_works: <HowItWorksSection steps={steps.length > 0 ? steps : undefined} />,
    features:     <FeaturesSection features={features.length > 0 ? features : undefined} />,
    // 제휴 코드는 넣지 않는다(대표 결정 — 제휴 미사용).
    // 이걸 넣으면 방문자별 값이라 이 화면을 캐시할 수 없고, 캐시하면 한 사람의 코드가
    // 굳어 모든 구매가 그 사람 실적이 된다. 되살리려면 resolveCheckoutAffiliateRef()를
    // 다시 불러 넘기고 아래 revalidate를 force-dynamic으로 되돌린다.
    pricing:      <PricingSection products={featuredProducts} affiliateRef="" showViewPricing={homeFiltered} />,
    testimonials: <TestimonialsSection testimonials={testimonials.length > 0 ? testimonials : undefined} />,
    faq:          <FAQSection faqs={faqs} />,
    cta:          <CTASection content={ctaContent} />,
  }

  return (
    <div className="theme-paper min-h-screen bg-paper font-sans text-ink">
      <JsonLd data={siteJsonLd} />
      <Navbar />
      <main>
        {visibleSections
          .map((s) => {
            const component = sectionMap[s.name]
            if (!component) return null
            return <div key={s.name}>{component}</div>
          })}
      </main>
      <Footer />
    </div>
  )
}
