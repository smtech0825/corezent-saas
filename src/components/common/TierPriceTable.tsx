/**
 * @컴포넌트: TierPriceTable
 * @설명: PC 대수별 월간·연간 요금표 — 기관 도입(/public-sector)과 요금(/pricing) 두 화면이 함께 쓴다
 *        (2026-12-14 수정계획 2-12: 기관 화면에 있던 표를 공용으로 옮김).
 *        대수 목록을 코드에 두지 않고 product_prices 옵션 행(축2 라벨, 없으면 license_tier)에서 그대로 읽는다.
 *        가격을 바꾸면 두 화면이 같이 바뀐다.
 */

import { formatPrice } from '@/lib/price'

/** 표를 만들 때 읽는 가격 행 */
export interface TierPriceRow {
  product_id: string
  interval: string | null
  price: number | string
  option_axis2_label: string | null
  license_tier: string | null
}

/** 표 한 줄 */
export interface TierRow {
  label: string
  monthly: number | null
  annual: number | null
  sortKey: number
}

/**
 * @함수명: buildTierRows
 * @설명: 한 제품의 가격 행들을 대수(축2 라벨) 기준으로 묶어 표 한 줄씩 만듭니다.
 * @매개변수: prices - 해당 제품의 활성 가격 행 배열
 * @반환값: 월 금액(없으면 연 금액) 오름차순 표 줄 배열
 */
export function buildTierRows(prices: TierPriceRow[]): TierRow[] {
  const map = new Map<string, TierRow>()
  for (const p of prices) {
    const label = (p.option_axis2_label ?? '').trim() || (p.license_tier ?? '').trim()
    if (!label) continue
    const cur = map.get(label) ?? { label, monthly: null, annual: null, sortKey: Number.MAX_SAFE_INTEGER }
    const amount = Number(p.price)
    if (!Number.isFinite(amount)) continue
    if (p.interval === 'annual') cur.annual = amount
    else if (p.interval === 'monthly') cur.monthly = amount
    cur.sortKey = cur.monthly ?? cur.annual ?? Number.MAX_SAFE_INTEGER
    map.set(label, cur)
  }
  return [...map.values()].sort((a, b) => a.sortKey - b.sortKey)
}

/**
 * @함수명: isAnnualTenMonths
 * @설명: 모든 줄의 연간 요금이 정확히 월 요금 × 10인지 봅니다 — 맞을 때만 「2개월 무료」 문구를 쓴다.
 * @매개변수: rows - 표 줄
 * @반환값: 모든 줄이 월×10이면 true
 */
export function isAnnualTenMonths(rows: TierRow[]): boolean {
  return rows.length > 0 && rows.every((r) => r.monthly !== null && r.annual !== null && r.annual === r.monthly * 10)
}

const TH = 'border border-ink bg-paper-shade px-4 py-2.5 font-sans font-bold text-[13px] tracking-wider'
const TD = 'border border-ink px-4 py-3'

/** 구분 · 월간 · 연간 표 */
export default function TierPriceTable({ rows }: { rows: TierRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className={`${TH} text-left`}>구분</th>
            <th className={`${TH} text-right`}>월간</th>
            <th className={`${TH} text-right`}>연간</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td className={`${TD} font-serif font-bold text-ink whitespace-nowrap`}>{r.label}</td>
              <td className={`${TD} text-right tabular-nums text-ink-soft`}>{r.monthly !== null ? formatPrice(r.monthly) : '—'}</td>
              <td className={`${TD} text-right tabular-nums text-ink-soft`}>{r.annual !== null ? formatPrice(r.annual) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
