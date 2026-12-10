/**
 * @파일: app/product/page.tsx
 * @설명: 상품 목록 페이지 (/product)
 *        - 판매 중 상품이 1개뿐이면 목록 대신 그 상품 상세로 보낸다(lib/sole-product.ts)
 *        - 둘 이상이면 DB에서 활성 상품을 가져와 카드 그리드로 표시
 *        - 각 카드에 "More Info" 버튼으로 상품 특징 아코디언 확장
 */

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { fetchSoleActiveProductSlug } from '@/lib/sole-product'
import { buildPageMetadata } from '@/lib/seo'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import ProductList from './ProductList'
import PublicSectorBanner from '@/components/common/PublicSectorBanner'
import { lowestPriceRow } from '@/lib/product-pricing'
import PageBreadcrumb from '@/components/common/PageBreadcrumb'

// 매 요청마다 서버가 다시 그리면 한 번에 1.6~2.4초를 쓴다(운영 실측).
// 관리자가 고친 내용이 늦게 보이면 안 되므로 60초로 짧게 잡는다 —
// 1분이면 편집 확인에 지장이 없고, 그 사이 들어온 방문자는 캐시를 받아 즉시 열린다.
// ★ 제휴 코드가 박히는 화면(홈·상품 상세)은 캐시하면 수수료가 잘못 붙어 제외했다.
export const revalidate = 60

export const metadata: Metadata = buildPageMetadata({
  path: '/product',
  title: '제품',
  description: 'CoreZent의 모든 소프트웨어 제품을 둘러보세요. 시간을 아껴주는 AI 자동화 도구와 생산성 앱.',
})

export default async function ProductPage() {
  const client = createAdminClient()

  // 판매 중 상품이 하나뿐이면 카드 1장짜리 목록을 보여 줄 이유가 없다 — 바로 상세로.
  // 임시 이동(307)이다: 상품이 다시 늘면 이 주소가 목록으로 돌아와야 하므로 영구 이동을 쓰지 않는다.
  const soleSlug = await fetchSoleActiveProductSlug(client)
  if (soleSlug) redirect(`/product/${soleSlug}`)

  // 활성 상품 + 가격 정보 조회 (order_index 순)
  // category_group(마이그레이션 035) 우선 조회 → 컬럼 미적용 시 폴백(목록은 정상, 카테고리 필터만 비활성)
  // 목록 카드는 list_description(목록 전용 짧은 소개)만 사용 — description(상세 HTML)은 목록에 노출하지 않는다
  const BASE_COLS = 'id, name, slug, tagline, list_description, category, features, tags, product_features, logo_url, badge_text, badge_color, is_active, order_index, product_prices(type, interval, price, is_active)'
  const withRes = await client
    .from('products')
    // 조달청 등록번호(054)도 이쪽에만 넣는다 — 미적용 환경에서는 BASE_COLS 폴백으로 목록이 계속 열린다
    .select('id, name, slug, tagline, list_description, category, category_group, features, tags, product_features, logo_url, badge_text, badge_color, is_active, order_index, procurement_class_number, procurement_item_number, product_prices(type, interval, price, is_active)')
    .eq('is_active', true)
    .order('order_index', { ascending: true })

  const { data: rawProducts } = withRes.error
    ? await client.from('products').select(BASE_COLS).eq('is_active', true).order('order_index', { ascending: true })
    : withRes

  // 상품별 월간/연간 가격 추출
  const products = (rawProducts ?? []).map((p) => {
    const prices = (p.product_prices ?? []) as Array<{ type: string; interval: string | null; price: number; is_active: boolean }>
    const activePrices = prices.filter((pr) => pr.is_active)
    // 대표가는 '첫 행'이 아니라 '최저가 행'으로 선택(고가 티어가 대표가로 노출되던 문제 방지)
    const monthly = lowestPriceRow(activePrices, (pr) => pr.type === 'subscription' && pr.interval === 'monthly')
    const annual = lowestPriceRow(activePrices, (pr) => pr.type === 'subscription' && pr.interval === 'annual')
    return {
      id: p.id as string,
      name: p.name as string,
      slug: p.slug as string,
      tagline: p.tagline as string | null,
      // 목록 전용 짧은 소개(plain text). 상세 description은 목록에서 사용하지 않음
      list_description: (p.list_description as string) ?? '',
      category: p.category as string,
      // 폴백(035 미적용) 시 컬럼이 없으므로 옵셔널로 안전 접근
      category_group: ((p as { category_group?: string | null }).category_group) ?? null,
      features: (p.features ?? []) as string[],
      tags: (p.tags ?? []) as string[],
      product_features: (p.product_features ?? []) as Array<{ icon: string; image_url: string; title: string; description: string }>,
      logo_url: p.logo_url as string | null,
      badgeText: (p.badge_text as string) ?? null,
      badgeColor: (p.badge_color as string) ?? 'blue',
      is_active: p.is_active as boolean,
      // 조달청 등록번호(054) — 폴백 시 키가 없어 undefined → 배지 미표시
      procurementClassNumber: ((p as { procurement_class_number?: string | null }).procurement_class_number) ?? null,
      procurementItemNumber: ((p as { procurement_item_number?: string | null }).procurement_item_number) ?? null,
      monthlyPrice: monthly?.price ?? null,
      annualPrice: annual?.price ?? null,
    }
  })

  return (
    <>
      <PageBreadcrumb trail={[{ name: '제품', path: '/product' }]} />
      <Navbar />
      <main className="theme-paper min-h-screen bg-paper text-ink">
        <section className="relative pt-10 sm:pt-14 pb-24 px-4 sm:px-6">
          {/* Glow */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 60% 40% at 50% 20%, rgba(29,63,176,0.04) 0%, transparent 70%)',
            }}
          />

          <div className="relative z-10 max-w-7xl mx-auto">
            {/* 헤더 */}
            <div className="text-center mb-16">
              <p className="text-pen text-sm font-semibold tracking-widest uppercase mb-4">
                제품 소개
              </p>
              <h1 className="text-4xl sm:text-5xl font-serif font-black text-ink mb-4">
                나를 위해 일하는 소프트웨어
              </h1>
              <p className="text-ink-soft text-lg max-w-xl mx-auto">
                우리가 만드는 모든 제품은 첫날부터 시간을 아끼고, 번거로움을 줄이고,
                실질적인 결과를 전하도록 설계되었습니다.
              </p>
            </div>

            {/* 기관 도입 안내 진입 — 헤더 아래 한 줄 배너 */}
            <PublicSectorBanner className="max-w-2xl mx-auto mb-12" />

            {/* 상품 목록 */}
            <ProductList products={products} />
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
