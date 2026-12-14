/**
 * @컴포넌트: TrustStrip
 * @설명: 홈 첫 화면(Hero) 바로 아래 「믿을 근거」 띠 한 줄 — 2026-12-14 수정계획 2-11.
 *        번호·발급 기관이 있는, 사이트에 이미 게시된 사실만 쓴다:
 *        조달청 물품식별번호(products 컬럼 — 상품 배지와 같은 출처) · 인공지능제품·서비스 확인서 ·
 *        저작권 등록(lib/certificates — 기관 도입 서류 카드와 같은 출처) · 창업기업제품 우선구매 대상.
 *        ⚠️ 도입 기관 수 같은 숫자는 대표님이 주시기 전에는 넣지 않는다(지어내지 않음).
 *        관리자 「섹션 설정」의 「믿을 근거 띠」로 켜고 끈다(name='trust').
 */

import { CERT_DOCS } from '@/lib/certificates'

/** 띠 한 칸 */
interface Item {
  label: string
  value: string
  mono: boolean
}

/** 믿을 근거 띠 */
export default function TrustStrip({ procurementItemNo }: { procurementItemNo: string | null }) {
  const items: Item[] = [
    ...(procurementItemNo ? [{ label: '조달청 물품식별번호', value: procurementItemNo, mono: true }] : []),
    ...CERT_DOCS.map((d) => ({ label: d.shortTitle, value: d.number, mono: true })),
    { label: '창업기업제품', value: '우선구매 대상', mono: false },
  ]

  return (
    <section aria-label="믿을 근거" className="border-b border-rule bg-paper-raised">
      <dl className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-6 grid grid-cols-2 lg:grid-cols-4 gap-y-4 lg:divide-x lg:divide-rule">
        {items.map((it) => (
          <div key={it.label} className="px-1 sm:px-4 text-center">
            <dt className="text-sm text-ink-soft break-keep">{it.label}</dt>
            {/* 번호는 중간에서 꺾이지 않게 한 줄 — 좁은 휴대폰(360px)에서도 들어가게 15px부터 */}
            <dd className={`mt-1 text-[15px] sm:text-lg font-semibold text-ink tabular-nums whitespace-nowrap ${it.mono ? 'font-mono' : ''}`}>
              {it.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
