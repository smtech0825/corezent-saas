/**
 * @파일: app/public-sector/page.tsx
 * @설명: 기관 도입 안내 페이지 — 부서 단위 도입을 검토하는 공공기관 담당자용.
 *        가격표는 product_prices 옵션 행을 읽어 그린다(대수를 코드에 나열하지 않는다).
 *        옵션이 늘거나 금액이 바뀌면 이 페이지도 자동으로 따라간다.
 *        조달청 등록번호는 products 컬럼(054)에서 읽고 — 상품 배지와 같은 단일 출처 —
 *        등록번호를 가진 상품이 하나도 없으면 그 블록을 통째로 숨긴다.
 *        칸 순서(2026-12-14 수정계획 2-13, 담당자가 보는 순서 — 지운 칸 없이 옮기기만):
 *        도입 근거(조달청·창업기업·서류) → 활용 사례(업무별 쓰임새 예시) → 도입 조건(사용 환경·보안·대수별 요금)
 *        → 구매 절차(+법령·세금계산서) → 기관용 질문 → 견적 요청.
 *        「도입 기관」 칸은 관리자 「도입 기관·사례」(front_partners)에 보임 기관이 있을 때만 활용 사례 앞에 나온다(0곳이면 칸 없음).
 *        활용 사례는 보임 사례(front_org_cases, 071)가 있으면 「실제 도입 사례」 카드 → 그 아래 기존 예시 4개.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildPageMetadata } from '@/lib/seo'
import TierPriceTable, { buildTierRows, type TierPriceRow } from '@/components/common/TierPriceTable'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import Section, { SectionHeader } from '@/components/ui/Section'
import QuoteForm from './QuoteForm'
import CertificateDocs from '@/components/common/CertificateDocs'
import PageBreadcrumb from '@/components/common/PageBreadcrumb'
import FAQSection from '@/components/sections/FAQSection'
import { renderRichHtml } from '@/lib/sanitize-html'
import UseCases, { OrgCaseList, OrgChipList, type OrgCase } from './UseCases'
import PurchaseSteps from './PurchaseSteps'

/**
 * 기관용 질문 — 관리자 FAQ(front_faqs)에 이미 게시된 것을 id로 골라 이 순서대로 보인다.
 * 답은 관리자에서 고치면 그대로 따라오고, 게시를 끄면 여기서도 빠진다.
 */
const ORG_FAQ_IDS = [
  '9033c155-dd5c-4f29-b0aa-49eafcc9eeea', // 내부망(폐쇄망)에서도 쓸 수 있나요?
  '0a81283f-9fae-45b3-a38b-8b57993dd076', // 자료가 외부로 나가나요? 감사에서 문제되지 않나요?
  'e2def2e5-ff0a-43ac-aebc-d9e79fd188b7', // 몇 대까지 쓸 수 있나요?
  'c2a7e1f0-3b1d-4f6a-9a21-38a0e00000f4', // 세금계산서를 받을 수 있나요?
]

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

export default async function PublicSectorPage() {
  const client = createAdminClient()

  const [productsRes, pricesRes, settingsRes, faqRes, orgsRes, casesRes] = await Promise.all([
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
    client.from('front_faqs').select('id, question, answer').eq('is_published', true).in('id', ORG_FAQ_IDS),
    client.from('front_partners').select('id, name, url').eq('is_visible', true).order('order_index'),
    client.from('front_org_cases').select('id, org_name, title, body, result').eq('is_visible', true).order('order_index'),
  ])
  const orgs = orgsRes.data ?? []
  const cases = (casesRes.data ?? []) as OrgCase[]

  const products = productsRes.data ?? []
  const prices = (pricesRes.data ?? []) as TierPriceRow[]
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
    .map((p) => ({ product: p, rows: buildTierRows(prices.filter((r) => r.product_id === p.id)) }))
    .filter((t) => t.rows.length > 1)

  // 기관용 질문 — ORG_FAQ_IDS 순서대로, 답은 서버에서 안전 HTML로
  const faqById = new Map((faqRes.data ?? []).map((f) => [f.id as string, f]))
  const orgFaqs = ORG_FAQ_IDS.flatMap((id) => {
    const f = faqById.get(id)
    return f ? [{ id, question: f.question as string, answerHtml: renderRichHtml(f.answer as string) }] : []
  })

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

        {/* ① 도입 근거 — 조달청 등록 · 창업기업 우선구매 · 인증·등록 서류 */}
        <Section tone="shade" width="text">
          <SectionHeader label="도입 근거" title="기관에서 구매하실 수 있는 근거" />
          <div className="space-y-10">
            {/* 조달청 등록 — 등록번호를 가진 상품이 없으면 이 묶음을 숨긴다 */}
            {hasProcurement && (
              <div>
                <h3 className="text-lg font-bold font-serif text-ink mb-4">조달청 등록</h3>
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
                {/* 판매 채널만 적는다 — 계약 방법(수의계약)은 아래 「수의계약 근거 법령」 칸이 담당한다.
                    벤처나라는 상품 판매 등록이 끝난 판매처라 빠지면 안 된다. */}
                <p className="mt-4 text-base text-ink-soft">판매 채널: corezent.com 직접 구매 · 벤처나라(바로주문 2천만원·초과는 견적주문)</p>
              </div>
            )}
            {companyName && (
              <div>
                <h3 className="text-lg font-bold font-serif text-ink mb-4">창업기업 우선구매</h3>
                <p className="text-base text-ink-soft">
                  {companyName}는 「중소기업창업 지원법」에 따른 창업기업 확인서를 보유하고 있습니다.
                  공공기관은 창업기업제품 구매목표비율 제도에 따라 연간 총 구매액의 8% 이상을 창업기업
                  제품으로 구매하도록 되어 있습니다.
                </p>
              </div>
            )}
            {/* 인증·등록 서류(가린 사본) — 조달 번호 유무와 상관없이 항상 보인다 */}
            <CertificateDocs heading="인공지능 확인서 · 저작권 등록" headingLevel="h3" />
            <p className="text-base text-ink-soft">보유 자격: 경쟁입찰참가자격등록 · 소프트웨어사업자신고 · 중소기업확인서 · 창업기업확인서 · 인공지능제품·서비스 확인서 · 저작권 등록</p>
          </div>
        </Section>

        {/* ② 도입 기관 — 관리자가 넣은 「보임」 기관만. 0곳이면 칸을 그리지 않는다. 아래 활용 사례와 같은 바탕이라 밑줄로 나눈다 */}
        {orgs.length > 0 && (
          <Section width="text" className="border-b border-rule">
            <SectionHeader label="도입 기관" title="지니워크를 쓰는 기관" sub="공개를 허락해 주신 기관만 싣습니다." />
            <OrgChipList orgs={orgs} />
          </Section>
        )}

        {/* ③ 활용 사례 — 관리자가 넣은 보임 사례가 있으면 실제 사례 → 그 아래 예시, 없으면 예시만(예시라고 밝힌다) */}
        <Section width="text">
          {cases.length > 0 ? (
            <>
              <SectionHeader label="활용 사례" title="실제 도입 사례" sub="공개를 허락해 주신 기관의 사례입니다." />
              <OrgCaseList cases={cases} />
              <h3 className="mt-16 font-serif text-xl font-bold text-ink text-center">업무별 쓰임새 예시</h3>
              <p className="mt-2 mb-6 text-base text-ink-soft text-center break-keep">
                실제 사례가 아니라, 지니워크 기능으로 할 수 있는 일을 업무별로 모은 예시입니다.
              </p>
            </>
          ) : (
            <SectionHeader
              label="활용 사례"
              title="업무별 쓰임새"
              sub="실제 도입 기관의 사례가 아니라, 지니워크 기능으로 할 수 있는 일을 업무별로 모은 예시입니다."
            />
          )}
          <UseCases />
        </Section>

        {/* ④ 도입 조건 — 사용 환경(폐쇄망 미지원은 「지원 안 함」으로만) · 보안 요약 · 대수별 요금 */}
        <Section tone="shade" width="text">
          <SectionHeader label="도입 조건" title="도입 전에 확인해 주세요" />
          <div className="space-y-10">
            <div className="border border-caution/20 bg-caution-soft rounded-xl p-5">
              <p className="text-base font-semibold text-caution mb-2">먼저 확인해 주세요</p>
              <ul className="space-y-1.5 text-base text-ink-soft list-disc pl-5">
                <li>인터넷에 연결된 PC에서 사용하는 프로그램입니다. 폐쇄망(내부망) 전용 환경은 지원하지 않습니다.</li>
                <li>문서 생성에 외부 AI 서비스를 이용합니다. 등록하신 AI 키(또는 구입한 크레딧)로 해당 서비스에 요청이 전송됩니다.</li>
                <li>도입 전 기관의 보안 지침에 맞는지 담당 부서와 확인해 주시기 바랍니다.</li>
              </ul>
            </div>
            {/* 보안 — 요약만 두고 자세한 설명은 /security 한 곳에서 관리한다(두 곳이 서로 어긋나지 않게) */}
            <div>
              <h3 className="text-lg font-bold font-serif text-ink mb-4">보안</h3>
              <div className="space-y-4 text-base text-ink-soft leading-relaxed">
                <p>
                  <b className="text-ink">AI는 본인 키로 쓰거나, 당사를 통해 크레딧을 구입해 쓸 수 있습니다.</b> 크레딧은 제품 구독을 구입하실 때 따로 견적을 내 드립니다. 앱 안에는 당사 AI 키가 들어 있지 않습니다.
                  본인 키를 등록하면 그 PC에만 암호화되어 저장되며 당사 서버로 전송되지 않고, AI 사용 내역과 비용은 본인 계정에서 관리됩니다.
                  크레딧을 구입하면 당사 AI 계정으로 호출되고 사용액은 크레딧에서 차감됩니다. 어느 쪽이든 문서 내용은 당사 서버로 오지 않습니다.
                  (무료 체험 키만 예외로, AI 요청이 당사 중계 서버를 거칩니다.)
                </p>
                <p>
                  <b className="text-ink">라이선스는 PC에 연결됩니다.</b> 인증 시 라이선스 키와 PC 고유번호가 전송되며,
                  문서 내용은 이 요청에 포함되지 않습니다.
                </p>
                <p>
                  가리는 항목·처리 방식 선택·기관 담당자 문답은{' '}
                  <Link href="/security" className="text-mark underline underline-offset-4">보안·개인정보 안내</Link>에
                  모두 정리해 두었습니다.
                </p>
              </div>
            </div>
            {/* 대수별 요금 — DB 옵션 행을 그대로 읽어 그린다(요금 화면과 같은 공용 표) */}
            <div>
              <h3 className="text-lg font-bold font-serif text-ink mb-1">대수별 요금</h3>
              <p className="text-sm text-ink-soft mb-4">PC 대수별 월·연 요금입니다(VAT 포함).</p>
              {tables.length === 0 ? (
                <p className="text-base text-ink-soft text-center">
                  현재 표시할 대수별 옵션이 없습니다.{' '}
                  <Link href="/pricing" className="text-mark underline">요금 페이지</Link>에서 확인해 주세요.
                </p>
              ) : (
                <div className="space-y-10">
                  {tables.map(({ product, rows }) => (
                    <div key={product.id}>
                      {tables.length > 1 && <p className="text-sm font-semibold text-ink mb-2">{product.name}</p>}
                      <TierPriceTable rows={rows} />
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
            </div>
          </div>
        </Section>

        {/* ⑤ 구매 절차 — 견적 → 계약 → 세금계산서 → 대금 지급 → 라이선스 전달(키는 대금 확인 뒤) */}
        <Section width="text">
          <SectionHeader label="구매 절차" title="기관 예산으로 도입하실 때" />
          <PurchaseSteps companyName={companyName} />
        </Section>

        {/* ⑥ 기관용 질문 — 관리자 FAQ에서 고른 것 */}
        {orgFaqs.length > 0 && <FAQSection faqs={orgFaqs} moreHref="/faq" />}

        {/* 견적 요청 */}
        {/* 바로 위 질문 칸이 회색 바탕이라 여기는 흰 바탕(회색 칸 두 개가 붙지 않게) */}
        <Section id="quote" width="text">
          <SectionHeader label="견적 요청" title="견적서를 보내드립니다" sub="기관명과 이메일만 있으면 요청하실 수 있습니다." />
          <QuoteForm />
        </Section>
      </main>

      <Footer />
    </div>
  )
}
