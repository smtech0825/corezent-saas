'use client'

/**
 * @컴포넌트: ProductBuyBar
 * @설명: 상품 상세 페이지 하단 고정(플로팅) 구매 바.
 *        요소 순서(좌→우): 옵션1(기간) → 옵션2(PC수 등, 있을 때만) → 수량 → 가격 → 구매 버튼.
 *        옵션 상품과 비옵션 상품을 공통 OptionRow[] 모델로 처리한다(축 옵션이 하나뿐이면 해당 세그먼트 미렌더).
 *        결제 링크는 buildCheckoutUrl을 그대로 재사용(미접촉). 바의 실제 높이를 측정해 `--buy-bar-h`
 *        CSS 변수로 노출 → 페이지가 그만큼 하단 패딩을 잡아 푸터·본문이 바에 가리지 않게 한다.
 *        휴대폰(lg 미만)에서 옵션이 접혀 있으면 선택 요약 줄을 가격 바로 밑에 둔다 — 따로 한 줄을
 *        차지하던 것을 합쳐 바 높이를 약 145px → 98px로 줄였다(2026-12-14 수정계획 2-1).
 */

import { useState, useMemo, useEffect, useRef } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { formatPrice } from '@/lib/price'
import { buildCheckoutUrl } from '@/lib/lemonsqueezy'
import { createClient } from '@/lib/supabase/client'
import { getUtmData, type UtmData } from '@/lib/cookies'
import QuantityStepper from '@/components/common/QuantityStepper'
import SegmentControl from '@/components/common/SegmentControl'
import DropUpSelect from '@/components/common/DropUpSelect'
import BankTransferModal from './BankTransferModal'
import type { OptionRow } from '@/lib/product-options'
import { EVENT, trackEvent } from '@/lib/analytics-events'

/** 계좌이체 안내(front_settings에서 서버가 읽어 전달) */
export interface BankTransferInfo {
  enabled: boolean
  bank: string
  accountNumber: string
  accountHolder: string
}

interface Props {
  productName: string
  isActive: boolean
  affiliateRef: string
  axis1Name: string | null
  axis2Name: string | null
  optionRows: OptionRow[]
  bankTransfer: BankTransferInfo
}

// 구매 버튼 공통 클래스(카드 Link · 계좌이체 button 공용)
// max-lg:flex-1 — lg 미만(스택 레이아웃)에서 버튼을 전폭으로(바가 lg에서 한 줄로 펴지므로 그 아래는 전폭 CTA)
const BUY_BTN_CLS =
  'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md text-sm font-semibold bg-pen text-white hover:bg-pen-dark hover:shadow-[0_8px_24px_rgba(29,63,176,0.25)] transition-all duration-200 whitespace-nowrap shrink-0 max-lg:flex-1'

// 결제방법 선택지 — 세그먼트 컨트롤과 폰 요약줄이 같은 이름을 쓰도록 한 곳에 둔다
const PAY_OPTIONS = [
  { value: 'card', label: '신용카드' },
  { value: 'bank_transfer', label: '계좌이체' },
] as const

/** 중복 제거 + 첫 등장 순서 유지 */
function uniqueInOrder(values: (string | null)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of values) {
    if (v && !seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  return out
}

/**
 * @함수명: ProductBuyBar
 * @설명: 선택한 옵션 조합의 단가×수량을 즉시 갱신하고 그 행의 checkout_url로 구매 버튼을 연결합니다.
 */
export default function ProductBuyBar({
  productName, isActive, affiliateRef, axis1Name, axis2Name, optionRows, bankTransfer,
}: Props) {
  const rows = optionRows

  // 로그인/UTM/할인코드는 클라이언트에서 스스로 확보(체크아웃 URL 주입 규칙 공통)
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const [utmData, setUtmData] = useState<UtmData | null>(null)
  const [discountCode, setDiscountCode] = useState('')
  // 결제방법(계좌이체 활성 시 노출) + 계좌이체 모달
  const [payMethod, setPayMethod] = useState<'card' | 'bank_transfer'>('card')
  const [modalOpen, setModalOpen] = useState(false)
  // 폰에서 옵션 줄을 접는다 — 바가 화면 높이의 1/4을 덮어 본문을 가리던 문제.
  // 접힌 상태에서는 선택 내용을 한 줄 요약으로 보여 주고, 누르면 펼쳐진다(lg 이상은 항상 펼침).
  const [optionsOpen, setOptionsOpen] = useState(false)
  useEffect(() => {
    const supa = createClient()
    supa.auth.getUser().then(async ({ data }) => {
      const u = data.user
      setUserId(u?.id ?? null)
      setUserEmail(u?.email ?? '')
      if (u?.id) {
        const { data: prof } = await supa.from('profiles').select('name').eq('id', u.id).maybeSingle()
        setUserName((prof?.name as string) ?? '')
      }
    })
    setUtmData(getUtmData())
    const c = new URLSearchParams(window.location.search).get('discount')
    if (c) setDiscountCode(c.trim().slice(0, 64))
  }, [])

  // 바의 실제 높이를 CSS 변수로 노출 → 페이지 하단 패딩과 동기화
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const root = document.documentElement
    const apply = () => root.style.setProperty('--buy-bar-h', `${el.offsetHeight}px`)
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.removeProperty('--buy-bar-h')
    }
  }, [])

  const axis1Options = useMemo(() => uniqueInOrder(rows.map((r) => r.axis1Label)), [rows])
  const axis2Options = useMemo(() => uniqueInOrder(rows.map((r) => r.axis2Label)), [rows])
  const hasAxis2 = axis2Options.length > 0
  const showAxis1 = axis1Options.length >= 2

  const first = rows[0]
  const [a1, setA1] = useState<string>(first?.axis1Label ?? '')
  const [a2, setA2] = useState<string>(first?.axis2Label ?? '')
  const [qty, setQty] = useState(1)

  function findRow(x1: string, x2: string) {
    return rows.find(
      (r) => (r.axis1Label ?? '') === x1 && (hasAxis2 ? (r.axis2Label ?? '') === x2 : true),
    )
  }
  function validAxis2For(x1: string): Set<string> {
    return new Set(
      rows.filter((r) => (r.axis1Label ?? '') === x1 && r.axis2Label).map((r) => r.axis2Label as string),
    )
  }
  function changeA1(next: string) {
    setA1(next)
    if (hasAxis2) {
      const valid = validAxis2For(next)
      if (!valid.has(a2)) {
        const firstValid = axis2Options.find((o) => valid.has(o))
        if (firstValid) setA2(firstValid)
      }
    }
  }

  const selected = useMemo(() => findRow(a1, a2) ?? first, [a1, a2, rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const validA2 = useMemo(() => validAxis2For(a1), [a1, rows]) // eslint-disable-line react-hooks/exhaustive-deps

  if (rows.length === 0 || !selected) return null

  const displayPrice = selected.price * qty
  // 폰에서 접혀 있을 때 보여 줄 선택 요약(예: "월간 · 1PC용 · 신용카드")
  const summaryParts = [
    showAxis1 ? a1 : null,
    hasAxis2 ? a2 : null,
    qty > 1 ? `${qty}개` : null,
    bankTransfer.enabled ? (PAY_OPTIONS.find((o) => o.value === payMethod)?.label ?? null) : null,
  ].filter(Boolean)
  const optionSummary = summaryParts.length > 0 ? summaryParts.join(' · ') : `수량 ${qty}개`

  const checkoutUrl = buildCheckoutUrl(
    selected.checkoutUrl,
    userId,
    { ...utmData, affiliate_ref: affiliateRef },
    qty,
    discountCode,
    // 로그인 사용자의 가입 이메일·이름을 체크아웃에 프리필(비로그인이면 빈 값 → 빌더가 생략)
    { email: userEmail, name: userName },
  )

  return (
    <div
      ref={barRef}
      className="fixed bottom-0 inset-x-0 z-[60] border-t border-rule bg-paper shadow-[0_-4px_24px_rgba(35,39,46,0.10)]"
    >
      {/* 좌우 패딩·max-width는 본문(px-4 sm:px-6 · max-w-4xl)과 동일 — 바 내용이 본문 폭 안에 머문다 */}
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-4">
          {/* 옵션1 · 옵션2 · 수량 · 결제방법 — lg 이상에서 한 줄(줄바꿈 방지), 그 아래는 접힘 */}
          <div
            className={`flex items-center flex-wrap lg:flex-nowrap gap-2.5 md:gap-3 min-w-0 ${
              optionsOpen ? '' : 'max-lg:hidden'
            }`}
          >
            {/* 옵션1(기간) — 값 2개 이하는 세그먼트, 3개 이상은 드롭업(폭 절약·상품 무관 일반 규칙) */}
            {showAxis1 && (
              axis1Options.length >= 3 ? (
                <DropUpSelect
                  label={axis1Name ?? '옵션'}
                  value={a1}
                  onChange={changeA1}
                  // 드롭업 메뉴는 값만 표시(가격은 바 우측 가격 영역에서만)
                  options={axis1Options.map((o) => ({ value: o, label: o }))}
                />
              ) : (
                <SegmentControl
                  label={axis1Name ?? '옵션'}
                  value={a1}
                  onChange={changeA1}
                  options={axis1Options.map((o) => ({ value: o, label: o }))}
                />
              )
            )}
            {/* 옵션2(PC수 등) — 동일 규칙. 미출시(무효) 조합은 disabled로 흐리게 */}
            {hasAxis2 && (
              axis2Options.length >= 3 ? (
                <DropUpSelect
                  label={axis2Name ?? '옵션'}
                  value={a2}
                  onChange={setA2}
                  // 드롭업 메뉴는 값만 표시(가격은 바 우측 가격 영역에서만). 미출시 조합은 라벨에 표기 + 비활성
                  options={axis2Options.map((o) => ({
                    value: o,
                    label: validA2.has(o) ? o : `${o} (미출시)`,
                    disabled: !validA2.has(o),
                  }))}
                />
              ) : (
                <SegmentControl
                  label={axis2Name ?? '옵션'}
                  value={a2}
                  onChange={setA2}
                  options={axis2Options.map((o) => ({
                    value: o,
                    label: validA2.has(o) ? o : `${o} (미출시)`,
                    disabled: !validA2.has(o),
                  }))}
                />
              )
            )}
            <QuantityStepper inline value={qty} onChange={setQty} />
            {/* 결제방법 — 계좌이체가 활성일 때만 노출(옵션→수량→결제방법 순서) */}
            {bankTransfer.enabled && (
              <SegmentControl
                label="결제방법"
                value={payMethod}
                onChange={(v) => setPayMethod(v === 'bank_transfer' ? 'bank_transfer' : 'card')}
                options={[...PAY_OPTIONS]}
              />
            )}

            {/* 폰에서 펼친 옵션을 다시 접는다(lg 이상은 항상 펼친 상태라 나오지 않는다) */}
            <button
              type="button"
              onClick={() => setOptionsOpen(false)}
              className="lg:hidden self-end h-10 px-3 text-xs font-medium text-pen underline underline-offset-2 cursor-pointer"
            >
              접기
            </button>
          </div>

          {/* 가격 + 구매하기 */}
          <div className="flex items-center justify-between lg:justify-end gap-4 lg:ml-auto shrink-0">
            <div className="leading-none min-w-0">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-bold text-ink tabular-nums">{formatPrice(displayPrice)}</span>
                {selected.suffix && <span className="text-sm text-ink-soft">{selected.suffix}</span>}
              </div>
              {qty > 1 && (
                <p className="text-[11px] text-ink-faint mt-1">
                  {formatPrice(selected.price)}{selected.suffix} × {qty}
                </p>
              )}
              {/* 폰에서 옵션이 접혀 있을 때만 — 무엇을 고른 상태인지 보여 주고 눌러서 펼친다.
                  글자는 작아도 누르는 자리는 위로 넓힌다(after). 아래로는 약관 링크를 덮지 않게 조금만 */}
              {!optionsOpen && (
                <button
                  type="button"
                  onClick={() => setOptionsOpen(true)}
                  aria-expanded={false}
                  className="lg:hidden relative mt-1 flex items-center gap-1 max-w-44 text-xs leading-none text-ink-soft cursor-pointer after:content-[''] after:absolute after:-inset-x-2 after:-top-4 after:-bottom-1"
                >
                  <span className="truncate">{optionSummary}</span>
                  <span className="shrink-0 font-medium text-pen">변경</span>
                </button>
              )}
            </div>

            {!isActive ? (
              <span className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md text-sm font-medium border border-dashed border-rule text-ink-faint whitespace-nowrap shrink-0 max-lg:flex-1">
                출시 예정
              </span>
            ) : payMethod === 'bank_transfer' && userId ? (
              // 계좌이체 + 로그인 → 모달 열기 (결제 시작 측정 — 상품명뿐, 개인정보 없음)
              <button
                onClick={() => { trackEvent(EVENT.BEGIN_CHECKOUT, { product: productName, method: 'bank_transfer', placement: 'buy-bar' }); setModalOpen(true) }}
                className={BUY_BTN_CLS}
                aria-label={`${productName} 계좌이체 구매`}
              >
                구매하기
                <ArrowRight size={14} />
              </button>
            ) : (
              // 카드(기존 LS 체크아웃) · 또는 비로그인(회원가입 유도)
              // 결제 시작 측정은 실제 체크아웃으로 나갈 때(로그인 상태)만 — 상품명뿐, 개인정보 없음
              <Link
                href={userId ? checkoutUrl : '/auth/register'}
                onClick={userId ? () => trackEvent(EVENT.BEGIN_CHECKOUT, { product: productName, method: 'card', placement: 'buy-bar' }) : undefined}
                className={BUY_BTN_CLS}
                aria-label={`${productName} 구매`}
              >
                구매하기
                <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>
        {/* 구매 전 약관 안내 한 줄 — 환불 조건은 약관 개정 예정이라 여기서 단정하지 않고 약관으로만 보낸다.
            바 높이는 ResizeObserver가 다시 재서 --buy-bar-h에 반영한다 */}
        {isActive && (
          <p className="mt-2 text-xs leading-tight text-ink-faint text-center lg:text-right">
            구매 전 <Link href="/legal/terms" className="underline underline-offset-2 hover:text-ink-soft">환불 규정과 이용약관</Link>을 확인해 주세요
          </p>
        )}
      </div>

      {/* 계좌이체 모달 — 로그인 사용자 + 계좌이체 선택 시 */}
      {modalOpen && (
        <BankTransferModal
          onClose={() => setModalOpen(false)}
          bank={bankTransfer.bank}
          accountNumber={bankTransfer.accountNumber}
          accountHolder={bankTransfer.accountHolder}
          amountWon={displayPrice}
          productName={productName}
          optionLabel={[selected.axis1Label, selected.axis2Label].filter(Boolean).join(' · ')}
          isSubscription={selected.suffix !== ''}
          productPriceId={selected.priceId}
          quantity={qty}
          sessionEmail={userEmail}
          registeredName={userName}
        />
      )}
    </div>
  )
}
