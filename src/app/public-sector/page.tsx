/**
 * @파일: app/public-sector/page.tsx
 * @설명: 기관 도입 안내 페이지 — 부서 단위 도입을 검토하는 공공기관 담당자용.
 *        가격표는 product_prices 옵션 행을 읽어 그린다(대수를 코드에 나열하지 않는다).
 *        옵션이 늘거나 금액이 바뀌면 이 페이지도 자동으로 따라간다.
 *        조달청 등록번호는 products 컬럼(054)에서 읽고 — 상품 배지와 같은 단일 출처 —
 *        등록번호를 가진 상품이 하나도 없으면 그 블록을 통째로 숨긴다.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildPageMetadata } from '@/lib/seo'
import { formatPrice } from '@/lib/price'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import Section, { SectionHeader } from '@/components/ui/Section'
import QuoteForm from './QuoteForm'
import CertificateDocs from '@/components/common/CertificateDocs'
import PageBreadcrumb from '@/components/common/PageBreadcrumb'

// 매 요청마다 서버가 다시 그리면 한 번에 1.6~2.4초를 쓴다(운영 실측).
// 관리자가 고친 내용이 늦게 보이면 안 되므로 60초로 짧게 잡는다 —
// 1분이면 편집 확인에 지장이 없고, 그 사이 들어온 방문자는 캐시를 받아 즉시 열린다.
// ★ 제휴 코드가 박히는 화면(홈·상품 상세)은 캐시하면 수수료가 잘못 붙어 제외했다.
export const revalidate = 60

export const metadata: Metadata = buildPageMetadata({
  path: '/public-sector',
  title: '지니워크 기관 도입 안내 — 수의계약·견적서·세금계산서',
  description:
    '공공기관 담당자를 위한 지니워크 도입·계약 정보. 수의계약 근거 법령, 창업기업 우선구매, 견적서·세금계산서 안내.',
})

/** 옵션 한 줄 — 같은 대수의 월/연 금액을 함께 담는다 */
interface OptionRow {
  label: string
  monthly: number | null
  annual: number | null
  sortKey: number
}

/**
 * @함수명: buildOptionRows
 * @설명: 한 제품의 가격 행들을 "대수(축2 라벨)" 기준으로 묶어 표 한 줄씩 만듭니다.
 *        대수 목록을 코드에 두지 않고 데이터에서 그대로 가져옵니다.
 * @매개변수: prices - 해당 제품의 활성 가격 행 배열
 * @반환값: 금액 오름차순으로 정렬된 표 줄 배열
 */
function buildOptionRows(prices: PriceRow[]): OptionRow[] {
  const map = new Map<string, OptionRow>()
  for (const p of prices) {
    const label = (p.option_axis2_label ?? '').trim() || (p.license_tier ?? '').trim()
    if (!label) continue
    const cur = map.get(label) ?? { label, monthly: null, annual: null, sortKey: Number.MAX_SAFE_INTEGER }
    const amount = Number(p.price)
    if (!Number.isFinite(amount)) continue
    if (p.interval === 'annual') cur.annual = amount
    else if (p.interval === 'monthly') cur.monthly = amount
    // 정렬은 월 금액(없으면 연 금액) 기준 — 대수가 늘수록 금액이 커지는 구조를 그대로 따른다
    const basis = cur.monthly ?? cur.annual ?? Number.MAX_SAFE_INTEGER
    cur.sortKey = basis
    map.set(label, cur)
  }
  return [...map.values()].sort((a, b) => a.sortKey - b.sortKey)
}

interface PriceRow {
  product_id: string
  interval: string | null
  price: number
  option_axis2_label: string | null
  license_tier: string | null
}

/**
 * 수의계약 근거 법령 — 조문과 금액 한도는 법령에 고정된 값이라 코드 상수로 둔다.
 * 화면에 흩어 놓지 않고 이 한 곳에서만 정의하고, 표는 이 배열을 그대로 그린다.
 */
const NEGOTIATED_CONTRACT_BASIS: { scope: string; law: string; limit: string }[] = [
  {
    scope: '국가기관·공공기관',
    law: '「국가를 당사자로 하는 계약에 관한 법률 시행령」 제26조제1항제5호가목',
    limit: '추정가격 5천만원 이하의 물품 제조·구매 및 용역 계약',
  },
  {
    scope: '지방자치단체',
    law: '「지방자치단체를 당사자로 하는 계약에 관한 법률 시행령」 제25조제1항제5호',
    limit: '추정가격 2천만원 이하의 물품 제조·구매 계약',
  },
]

export default async function PublicSectorPage() {
  const client = createAdminClient()

  const [productsRes, pricesRes, settingsRes] = await Promise.all([
    client
      .from('products')
      .select('id, name, slug, system_requirements, procurement_item_number, procurement_class_number')
      .eq('is_active', true)
      .order('order_index'),
    client
      .from('product_prices')
      .select('product_id, interval, price, option_axis2_label, license_tier')
      .eq('is_active', true),
    client.from('front_settings').select('key, value').in('key', ['company_name']),
  ])

  const products = productsRes.data ?? []
  const prices = (pricesRes.data ?? []) as PriceRow[]
  const settings = new Map((settingsRes.data ?? []).map((r) => [r.key, (r.value ?? '').trim()]))

  // 상호는 사이트 공통 설정(front_settings.company_name) 한 곳에서만 읽는다.
  // 비어 있으면 상호가 들어가는 문장 자체를 렌더링하지 않는다(임의 표기 금지).
  const companyName = settings.get('company_name') ?? ''

  // 조달청 등록번호는 products 컬럼(마이그레이션 054)이 단일 출처 —
  // 상품 목록·상세의 "조달청 등록" 배지가 읽는 값과 같은 곳을 읽는다.
  // (같은 번호가 front_settings에도 들어 있었으나 두 곳이 어긋날 수 있어 상품 쪽으로 통일했다.)
  const procurementProducts = products
    .map((p) => ({
      id: String(p.id),
      name: String(p.name ?? ''),
      itemNo: String(p.procurement_item_number ?? '').trim(),
      classNo: String(p.procurement_class_number ?? '').trim(),
    }))
    .filter((p) => p.itemNo || p.classNo)
  const hasProcurement = procurementProducts.length > 0

  // 대수 옵션이 2가지 이상인 제품만 "부서 단위 도입" 대상으로 본다.
  // 특정 제품 slug를 코드에 박지 않는다 — 옵션 구조를 갖춘 제품이면 자동으로 표에 나온다.
  const tables = products
    .map((p) => ({ product: p, rows: buildOptionRows(prices.filter((r) => r.product_id === p.id)) }))
    .filter((t) => t.rows.length > 1)

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      <PageBreadcrumb trail={[{ name: '기관 도입', path: '/public-sector' }]} />
      <Navbar />

      <main className="flex-1">
        {/* 머리말 */}
        <Section width="text" className="pb-8 sm:pb-10">
          <SectionHeader
            label="기관 도입"
            title="부서 단위 도입을 검토하시나요?"
            sub="대수별 요금과 견적 요청 경로를 한 페이지에 정리했습니다."
            headingLevel="h1"
          />
        </Section>

        {/* 조달청 등록 정보 — 등록번호를 가진 상품이 없으면 블록 자체를 숨긴다 */}
        {hasProcurement && (
          <Section tone="shade" width="text" className="py-10 sm:py-12">
            <h2 className="text-lg font-bold font-serif text-ink mb-4">조달청 등록 정보</h2>
            <div className="space-y-5">
              {procurementProducts.map((p) => (
                <div key={p.id}>
                  {/* 등록 상품이 둘 이상일 때만 어느 상품의 번호인지 밝힌다 */}
                  {procurementProducts.length > 1 && p.name && (
                    <p className="text-sm font-semibold text-ink mb-2">{p.name}</p>
                  )}
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {p.itemNo && (
                      <div className="border border-rule bg-paper-raised rounded-xl px-5 py-4">
                        <dt className="text-xs text-ink-faint">물품식별번호</dt>
                        <dd className="text-xl font-mono font-bold text-ink mt-1 tracking-wide">{p.itemNo}</dd>
                      </div>
                    )}
                    {p.classNo && (
                      <div className="border border-rule bg-paper-raised rounded-xl px-5 py-4">
                        <dt className="text-xs text-ink-faint">물품분류번호</dt>
                        <dd className="text-xl font-mono font-bold text-ink mt-1 tracking-wide">{p.classNo}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              ))}
            </div>
            {/* 우선구매·보유 자격·판매 채널 — 블록이 보일 때 항상 함께 표시(기존 톤 그대로) */}
            <div className="mt-4 space-y-1.5 text-base text-ink-soft">
              {companyName && (
                <p>
                  {companyName}는 「중소기업창업 지원법」에 따른 창업기업 확인서를 보유하고 있습니다.
                  공공기관은 창업기업제품 구매목표비율 제도에 따라 연간 총 구매액의 8% 이상을 창업기업
                  제품으로 구매하도록 되어 있습니다.
                </p>
              )}
              <p>보유 자격: 경쟁입찰참가자격등록 · 소프트웨어사업자신고 · 중소기업확인서 · 창업기업확인서 · 인공지능제품·서비스 확인서 · 저작권 등록</p>
              {/* 판매 채널만 적는다 — 계약 방법(수의계약)은 아래 「수의계약 근거 법령」 칸이 담당한다.
                  벤처나라는 상품 판매 등록이 끝난 판매처라 빠지면 안 된다. */}
              <p>판매 채널: corezent.com 직접 구매 · 벤처나라(바로주문 2천만원·초과는 견적주문)</p>
            </div>
          </Section>
        )}

        {/* 인증·등록 서류(가린 사본) — 조달 번호 유무와 상관없이 항상 보인다 */}
        <Section width="text" className="py-10 sm:py-12">
          <CertificateDocs />
        </Section>

        {/* 대수별 요금 — DB 옵션 행을 그대로 읽어 그린다 */}
        <Section width="content">
          <SectionHeader label="요금" title="대수별 요금" sub="PC 대수별 월·연 요금입니다(VAT 포함)." />
          {tables.length === 0 ? (
            <p className="text-base text-ink-soft text-center">
              현재 표시할 대수별 옵션이 없습니다.{' '}
              <Link href="/pricing" className="text-mark underline">요금 페이지</Link>에서 확인해 주세요.
            </p>
          ) : (
            <div className="space-y-10">
              {tables.map(({ product, rows }) => (
                <div key={product.id}>
                  <h3 className="text-base font-bold font-serif text-ink mb-3">{product.name}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr>
                          <th className="border border-ink bg-paper-shade px-4 py-2.5 text-left font-sans font-bold text-[13px] tracking-wider">구분</th>
                          <th className="border border-ink bg-paper-shade px-4 py-2.5 text-right font-sans font-bold text-[13px] tracking-wider">월간</th>
                          <th className="border border-ink bg-paper-shade px-4 py-2.5 text-right font-sans font-bold text-[13px] tracking-wider">연간</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.label}>
                            <td className="border border-ink px-4 py-3 font-serif font-bold text-ink whitespace-nowrap">{r.label}</td>
                            <td className="border border-ink px-4 py-3 text-right tabular-nums text-ink-soft">
                              {r.monthly !== null ? formatPrice(r.monthly) : '—'}
                            </td>
                            <td className="border border-ink px-4 py-3 text-right tabular-nums text-ink-soft">
                              {r.annual !== null ? formatPrice(r.annual) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {product.system_requirements && (
                    <p className="text-xs text-ink-faint mt-2">사용 환경 · {product.system_requirements}</p>
                  )}
                </div>
              ))}
              <p className="text-xs text-ink-faint">
                기관 구매 시 필요한 조건은 견적서로 안내드립니다.
              </p>
            </div>
          )}
        </Section>

        {/* 기관 예산으로 구매하기 — 절차만 안내한다 */}
        <Section tone="shade" width="text">
          <SectionHeader label="구매 절차" title="기관 예산으로 도입하실 때" />
          <ol className="space-y-4">
            {[
              ['견적 요청', '아래 폼에 기관·부서·도입 예정 PC 수를 남겨 주세요.'],
              ['견적서 회신', '입력하신 이메일로 견적서를 보내드립니다.'],
              ['내부 절차 진행', '받으신 견적서로 부서 내 구매 절차를 진행하시면 됩니다.'],
              ['라이선스 전달', '구매가 확정되면 라이선스 키를 전달해 드립니다.'],
            ].map(([title, desc], i) => (
              <li key={title} className="flex gap-4">
                <span className="shrink-0 w-7 h-7 rounded-full bg-mark/10 border border-mark/30 text-mark text-xs font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <p className="text-base font-semibold text-ink">{title}</p>
                  <p className="text-base text-ink-soft mt-0.5">{desc}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-xs text-ink-faint mt-6">
            필요한 서류나 계약 방식은 기관마다 다릅니다. 견적 요청 시 필요한 서류를 함께 적어 주시면 확인해 회신드립니다.
          </p>

          {/* 수의계약 근거 법령 — 조문·한도는 NEGOTIATED_CONTRACT_BASIS 값을 그대로 표시한다 */}
          <div className="mt-10">
            <h3 className="text-base font-bold font-serif text-ink mb-3">수의계약 근거 법령</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="border border-ink bg-paper-shade px-4 py-2.5 text-left font-sans font-bold text-[13px] tracking-wider whitespace-nowrap">구분</th>
                    <th className="border border-ink bg-paper-shade px-4 py-2.5 text-left font-sans font-bold text-[13px] tracking-wider">근거</th>
                    <th className="border border-ink bg-paper-shade px-4 py-2.5 text-left font-sans font-bold text-[13px] tracking-wider">수의계약 가능 범위</th>
                  </tr>
                </thead>
                <tbody>
                  {NEGOTIATED_CONTRACT_BASIS.map((row) => (
                    <tr key={row.scope}>
                      <td className="border border-ink px-4 py-3 font-serif font-bold text-ink whitespace-nowrap">{row.scope}</td>
                      <td className="border border-ink px-4 py-3 text-ink-soft">{row.law}</td>
                      <td className="border border-ink px-4 py-3 text-ink-soft">{row.limit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-faint mt-2">
              위 금액은 법령상 한도이며, 실제 적용 여부와 절차는 기관 계약 담당 부서의 판단에 따릅니다.
            </p>
          </div>

          {/* 세금계산서 발행 — 수의계약·계좌이체 건에 한정한 안내.
              카드 결제(홈페이지 즉시 결제) 건은 발행 주체 확인이 끝나지 않아 여기 넣지 않는다. */}
          <div className="mt-10">
            <h3 className="text-base font-bold font-serif text-ink mb-3">세금계산서 발행</h3>
            <p className="text-base text-ink-soft leading-relaxed">
              기관 수의계약 및 계좌이체 구매 건은 세금계산서를 발행해 드립니다. 견적 요청 시
              기관명·사업자등록번호·담당자 연락처를 함께 적어 주시면 계약과 함께 처리해 드립니다.
            </p>
          </div>
        </Section>

        {/* 보안 — 요약만 두고 자세한 설명은 /security 한 곳에서 관리한다(두 곳이 서로 어긋나지 않게) */}
        <Section width="text">
          <SectionHeader label="보안" title="어떻게 동작하는지 그대로 말씀드립니다" />
          <div className="space-y-4 text-base text-ink-soft leading-relaxed">
            <p>
              <b className="text-ink">AI는 본인 키로 쓰거나, 당사를 통해 크레딧을 구입해 쓸 수 있습니다.</b> 앱 안에는 당사 AI 키가 들어 있지 않습니다.
              본인 키를 등록하면 그 PC에만 암호화되어 저장되며 당사 서버로 전송되지 않고, AI 사용 내역과 비용은 본인 계정에서 관리됩니다.
              크레딧을 구입하면 당사 AI 계정으로 호출되고 사용액은 크레딧에서 차감됩니다. 어느 쪽이든 문서 내용은 당사 서버로 오지 않습니다.
              (무료 체험 키만 예외로, AI 요청이 당사 중계 서버를 거칩니다.)
            </p>
            <p>
              <b className="text-ink">라이선스는 PC에 연결됩니다.</b> 인증 시 라이선스 키와 PC 고유번호가 전송되며,
              문서 내용은 이 요청에 포함되지 않습니다.
            </p>
            <div className="border border-caution/20 bg-caution-soft rounded-xl p-5">
              <p className="text-base font-semibold text-caution mb-2">먼저 확인해 주세요</p>
              <ul className="space-y-1.5 text-base text-ink-soft list-disc pl-5">
                <li>인터넷에 연결된 PC에서 사용하는 프로그램입니다. 폐쇄망(내부망) 전용 환경은 지원하지 않습니다.</li>
                <li>문서 생성에 외부 AI 서비스를 이용합니다. 등록하신 AI 키(또는 구입한 크레딧)로 해당 서비스에 요청이 전송됩니다.</li>
                <li>도입 전 기관의 보안 지침에 맞는지 담당 부서와 확인해 주시기 바랍니다.</li>
              </ul>
            </div>
            <p>
              가리는 항목·처리 방식 선택·기관 담당자 문답은{' '}
              <Link href="/security" className="text-mark underline underline-offset-4">보안·개인정보 안내</Link>에
              모두 정리해 두었습니다.
            </p>
          </div>
        </Section>

        {/* 견적 요청 */}
        <Section id="quote" tone="shade" width="text">
          <SectionHeader label="견적 요청" title="견적서를 보내드립니다" sub="기관명과 이메일만 있으면 요청하실 수 있습니다." />
          <QuoteForm />
        </Section>
      </main>

      <Footer />
    </div>
  )
}
