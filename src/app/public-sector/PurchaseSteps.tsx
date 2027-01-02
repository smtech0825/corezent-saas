/**
 * @컴포넌트: PurchaseSteps
 * @설명: 기관 도입 화면 「구매 절차」 칸 내용 — 단계 목록 + 수의계약 근거 법령 표 + 세금계산서 안내.
 *        2026-12-14 수정계획 2-13에서 page.tsx(300줄 상한)에서 떼어 냄. 단계 순서:
 *        견적 요청 → 견적서 회신 → 계약 → 세금계산서 발행 → 대금 지급 → 라이선스 전달.
 *        ★ 키는 대금을 받은 뒤에 전달한다(대표님 확인 2026-12-14).
 */

/** 구매 절차 — 견적 → 계약 → 세금계산서 → 대금 지급 → 라이선스 전달 */
const PURCHASE_STEPS: [string, string][] = [
  ['견적 요청', '아래 폼에 기관·부서·도입 예정 PC 수를 남겨 주세요.'],
  ['견적서 회신', '입력하신 이메일로 견적서를 보내드립니다.'],
  ['계약', '받으신 견적서로 기관 내부 구매 절차와 계약을 진행하시면 됩니다.'],
  ['세금계산서 발행', '기관명·사업자등록번호로 세금계산서를 발행해 드립니다.'],
  ['대금 지급', '세금계산서를 받으신 뒤 기관 절차에 따라 지급해 주시면 됩니다.'],
  ['라이선스 전달', '대금이 확인되면 라이선스 키를 전달해 드립니다.'],
]

/**
 * 수의계약 근거 법령 — 조문과 금액 한도는 법령에 고정된 값이라 코드 상수로 둔다(2027-01-02 국가법령정보센터 대조).
 * 화면에 흩어 놓지 않고 이 한 곳에서만 정의하고, 표는 이 배열을 그대로 그린다.
 */
const NEGOTIATED_CONTRACT_BASIS: { scope: string; law: string; limits: string[] }[] = [
  {
    scope: '국가기관·공공기관',
    law: '「국가를 당사자로 하는 계약에 관한 법률 시행령」 제26조제1항제5호가목, 제30조',
    limits: ['추정가격 2천만원 이하 : 견적 1곳', '2천만원 초과 1억원 이하 : 소기업·소상공인과 계약할 때, 견적 2곳 이상'],
  },
  {
    scope: '지방자치단체',
    law: '「지방자치단체를 당사자로 하는 계약에 관한 법률 시행령」 제25조제1항제5호, 제30조',
    limits: ['위와 같음'],
  },
]

/** 구매 절차 본문(칸 제목은 page.tsx의 SectionHeader). companyName은 사이트 공통 상호 — 비면 그 문장만 뺀다 */
export default function PurchaseSteps({ companyName }: { companyName: string }) {
  return (
    <>
      <ol className="space-y-4">
        {PURCHASE_STEPS.map(([title, desc], i) => (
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
                  <td className="border border-ink px-4 py-3 text-ink-soft">{row.limits.map((l) => <p key={l}>{l}</p>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-ink-soft mt-2">
          추정가격은 부가가치세를 뺀 금액입니다.{companyName && ` ${companyName}는 소기업(소상공인)입니다.`}
        </p>
        <p className="text-xs text-ink-faint mt-1">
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
    </>
  )
}
