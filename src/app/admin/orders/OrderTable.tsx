'use client'

/**
 * @컴포넌트: OrderTable
 * @설명: 관리자 주문 목록 클라이언트 컴포넌트
 *        - 검색 (Order ID / 이메일) — 디바운싱 400ms
 *        - 페이지네이션 (15개/페이지)
 *        - Expire Date 컬럼 (amber 배지)
 *        - 취소/만료 주문 → red 'expired' 배지
 */

import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Search, ChevronLeft, ChevronRight, Download, Check, Loader2 } from 'lucide-react'
import { formatMoney } from '@/lib/money'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import SelectField from '@/components/common/SelectField'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import ActiveFilters, { replaceQuery, type FilterChip } from '../_components/ActiveFilters'

const PAGE_SIZE = 15

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })
}

// 구입 일시 — 날짜 + 시:분 (관리자 주문 목록 "날짜" 컬럼용)
function fmtDateTime(d: string) {
  return new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

export interface Order {
  id: string
  shortId: string
  email: string
  name: string
  productName: string
  option: string
  amount: number
  currency: string
  status: string
  created_at: string
  expires_at: string | null
  period: string | null
  paymentMethod: string           // 'card' | 'bank_transfer'
  depositorEmail: string | null
  depositExpiresAt: string | null  // 계좌이체 입금 기한(+3일)
}

interface Props {
  orders: Order[]
  totalRevenueLabel: string
  /** 처음 걸 조건 — 주소의 ?status=·?from=·?to= (없으면 전체). 검색어는 주소에 두지 않는다 */
  initialStatus?: string
  initialFrom?: string
  initialTo?: string
}

/** 상태 고르기 값 → 걸린 조건 칩 글자 */
const STATUS_LABEL: Record<string, string> = {
  paid: '결제됨', pending_deposit: '입금 대기', pending: '대기 중', refunded: '환불됨', cancelled: '취소됨',
}

function getStatusBadge(o: Order): { label: string; cls: string } {
  // 1순위: refunded는 항상 refunded 표시
  if (o.status === 'refunded') {
    return { label: '환불됨', cls: 'text-info bg-info-soft' }
  }
  // 계좌이체 입금 대기 — 입금 기한(+3일) 경과 시 '기한 초과'
  if (o.status === 'pending_deposit') {
    const overdue = o.depositExpiresAt ? new Date(o.depositExpiresAt) < new Date() : false
    return overdue
      ? { label: '기한 초과', cls: 'text-danger bg-danger-soft' }
      : { label: '입금 대기', cls: 'text-caution bg-caution-soft' }
  }
  // 2순위: 만료일이 지났거나 cancelled → expired
  const isExpired = o.expires_at ? new Date(o.expires_at) < new Date() : false
  if (o.status === 'cancelled' || isExpired) {
    return { label: '만료됨', cls: 'text-danger bg-danger-soft' }
  }
  // 3순위: paid → active
  if (o.status === 'paid') {
    return { label: '활성', cls: 'text-ok bg-ok-soft' }
  }
  const map: Record<string, { label: string; cls: string }> = {
    pending: { label: '대기 중', cls: 'text-caution bg-caution-soft' },
  }
  return map[o.status] ?? { label: o.status, cls: 'text-ink-soft bg-paper-shade' }
}

export default function OrderTable({ orders, totalRevenueLabel, initialStatus = '', initialFrom = '', initialTo = '' }: Props) {
  const router = useRouter()
  const confirm = useConfirm()
  const [rawSearch, setRawSearch] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  // 필터: 상태 · 기간(날짜 범위)
  const [statusFilter, setStatusFilter] = useState(initialStatus)
  const [dateFrom, setDateFrom] = useState(initialFrom)
  const [dateTo, setDateTo] = useState(initialTo)

  // 계좌이체 입금 확인 진행 상태(주문 id)
  const [confirming, setConfirming] = useState<string | null>(null)

  // 계좌이체 입금 확인 — status=paid + deposit_confirmed_at 기록. 지니워크는 라이선스 발급·안내 메일까지 자동
  async function confirmDeposit(o: Order) {
    const orderId = o.id
    const gw = o.productName.includes('지니워크')
    if (!(await confirm({
      title: '입금을 확인했나요?',
      rows: [
        { label: '주문', value: `#${o.shortId}`, mono: true },
        { label: '주문자', value: o.name ? `${o.name} (${o.email})` : o.email },
        { label: '금액', value: formatMoney(o.amount, o.currency) },
        { label: '상품', value: [o.productName, o.option].filter(Boolean).join(' · ') || '—' },
      ],
      body: gw
        ? '결제 완료로 바뀌고, 지니워크 키가 자동 발급되어 고객에게 안내 메일(가이드 PDF 첨부)이 갑니다.'
        : '결제 완료로 바뀝니다. 이 제품은 라이선스를 직접 보내 주세요.',
      action: gw ? '입금 확인하고 키 발급' : '입금 확인',
    }))) return
    setConfirming(orderId)
    try {
      const res = await fetch('/api/admin/orders/confirm-deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      })
      const body = (await res.json().catch(() => ({}))) as { error?: string; issued?: number; warnings?: string[] }
      if (!res.ok) {
        window.alert(body.error ?? '확인 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.')
        setConfirming(null)
        return
      }
      const warnings = body.warnings ?? []
      if (body.issued || warnings.length) {
        window.alert([
          body.issued ? `라이선스 ${body.issued}개를 발급했습니다.` : '결제 완료로 처리했습니다.',
          ...warnings.map((w) => `⚠ ${w}`),
          ...(warnings.length ? [] : ['고객에게 안내 메일을 보냈습니다.']),
        ].join('\n'))
      }
      router.refresh()
    } catch {
      window.alert('네트워크 오류입니다. 다시 시도해 주세요.')
      setConfirming(null)
    }
  }

  // 검색 디바운싱 400ms
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(rawSearch)
      setPage(1)
    }, 400)
    return () => clearTimeout(t)
  }, [rawSearch])

  // 필터 변경 시 첫 페이지로 + 상태·기간을 주소에 남긴다(새로 고침·뒤로 가기에도 유지)
  useEffect(() => {
    setPage(1)
    replaceQuery({ status: statusFilter, from: dateFrom, to: dateTo })
  }, [statusFilter, dateFrom, dateTo])

  // 검색 + 상태 + 기간 필터링
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const fromTs = dateFrom ? new Date(dateFrom + 'T00:00:00').getTime() : null
    const toTs = dateTo ? new Date(dateTo + 'T23:59:59.999').getTime() : null
    return orders.filter((o) => {
      if (q && !(o.shortId.toLowerCase().includes(q) || o.email.toLowerCase().includes(q) || o.name.toLowerCase().includes(q))) return false
      if (statusFilter && o.status !== statusFilter) return false
      const ts = new Date(o.created_at).getTime()
      if (fromTs !== null && ts < fromTs) return false
      if (toTs !== null && ts > toTs) return false
      return true
    })
  }, [orders, search, statusFilter, dateFrom, dateTo])

  // 현재 필터 결과를 CSV로 내보내기 (표시금액 + 원시 cents·통화 병행 — 회계용)
  function handleExport() {
    const header = ['주문ID', '이름', '이메일', '상품', '옵션', '금액(표시)', '금액(최소단위)', '통화', '상태', '결제수단', '주기', '주문일시', '만료일']
    const esc = (v: unknown) => {
      const s = String(v ?? '')
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const lines = filtered.map((o) =>
      [o.shortId, o.name, o.email, o.productName, o.option, formatMoney(o.amount, o.currency), o.amount, o.currency, o.status,
       o.paymentMethod === 'bank_transfer' ? '계좌이체' : '신용카드', o.period ?? '',
       new Date(o.created_at).toISOString(), o.expires_at ? new Date(o.expires_at).toISOString() : '']
        .map(esc).join(','),
    )
    // 앞에 BOM(﻿)을 붙여 Excel에서 한글이 깨지지 않게 한다.
    const csv = '﻿' + [header.join(','), ...lines].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // 걸린 조건 칩 — ✕는 그 조건만 푼다
  const chips: FilterChip[] = []
  if (statusFilter) chips.push({ label: STATUS_LABEL[statusFilter] ?? statusFilter, onClear: () => setStatusFilter('') })
  if (dateFrom || dateTo) {
    chips.push({
      label: dateFrom && dateTo ? `기간 ${dateFrom} ~ ${dateTo}` : dateFrom ? `${dateFrom}부터` : `${dateTo}까지`,
      onClear: () => { setDateFrom(''); setDateTo('') },
    })
  }
  if (search.trim()) chips.push({ label: `검색 "${search.trim()}"`, onClear: () => { setRawSearch(''); setSearch('') } })
  function clearAllFilters() {
    setStatusFilter(''); setDateFrom(''); setDateTo(''); setRawSearch(''); setSearch('')
  }

  // 페이지네이션
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const pageStart = Math.max(1, safePage - 2)
  const pageEnd = Math.min(totalPages, pageStart + 4)
  const pageNums: number[] = []
  for (let i = pageStart; i <= pageEnd; i++) pageNums.push(i)

  return (
    <PageContainer variant="admin" className="space-y-6">
      {/* 헤더 */}
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">주문</h1>
        <p className="text-sm text-ink-soft mt-1">총 {orders.length}건의 주문</p>
        {/* 금액 기본은 검정(ink) — 증감 같은 비교 맥락이 없는 합계라 색을 쓰지 않는다 */}
        <p className="text-3xl font-bold text-ink mt-2 tabular-nums">
          {totalRevenueLabel}
        </p>
        <p className="text-xs text-ink-faint mt-0.5">총 매출 (결제 완료)</p>
      </div>

      {/* 검색 · 필터 · 내보내기 — 한 블록. 윗줄 검색/아랫줄 필터로 흩어져 있던 것을
          모았다. 좁은 화면에서는 flex-wrap으로 줄바꿈되고 가로 스크롤은 생기지 않는다.
          검색·필터·내보내기가 하는 일은 그대로다(배치만 이동). */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint pointer-events-none" />
          <input
            value={rawSearch}
            onChange={(e) => setRawSearch(e.target.value)}
            placeholder="주문 ID 또는 이메일로 검색…"
              aria-label="검색"
            className="w-64 bg-paper border border-rule rounded-lg pl-9 pr-4 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark transition-colors"
          />
        </div>
        <SelectField
          size="sm"
          wrapperClassName="w-32"
          aria-label="주문 상태 필터"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">전체 상태</option>
          <option value="paid">결제됨</option>
          <option value="pending_deposit">입금 대기</option>
          <option value="pending">대기 중</option>
          <option value="refunded">환불됨</option>
          <option value="cancelled">취소됨</option>
        </SelectField>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="시작일"
          className="bg-paper border border-rule rounded-lg px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-mark"
        />
        <span className="text-ink-faint text-sm">~</span>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="종료일"
          className="bg-paper border border-rule rounded-lg px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-mark"
        />
        <button
          type="button"
          onClick={handleExport}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-mark border border-mark/40 hover:border-mark/60 hover:bg-mark/5 px-3 py-2.5 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {/* 무엇이 내보내지는지 버튼에 적는다 — 거른 결과만 나간다 */}
          <Download size={14} /> CSV 내보내기 · {chips.length > 0 ? '지금 조건' : '전체'} {filtered.length}건
        </button>
      </div>

      <ActiveFilters chips={chips} count={filtered.length} onClearAll={clearAllFilters} />

      {/* 테이블 카드 */}
      <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState message={(search || statusFilter || dateFrom || dateTo) ? '조건에 맞는 주문이 없습니다.' : '주문이 없습니다.'} />
        ) : (
          <>
            <div className="overflow-x-auto">
              {/* table-cards — 휴대폰 폭에서는 줄마다 카드(globals.css, 수정계획 5-12) */}
              <table className="w-full text-sm table-cards">
                <thead>
                  <tr className="border-b border-rule">
                    <th className="text-left px-6 py-3 text-xs text-ink-faint font-medium">주문 ID</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">고객</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">상품 · 옵션</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">금액</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">상태</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">결제방법</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">결제 주기</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">날짜</th>
                    <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium">만료일</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((o) => {
                    const badge = getStatusBadge(o)
                    const isBank = o.paymentMethod === 'bank_transfer'
                    return (
                      <tr
                        key={o.id}
                        onClick={() => router.push(`/admin/orders/${o.id}`)}
                        className="border-b border-rule/50 hover:bg-paper-shade transition-colors cursor-pointer"
                      >
                        <td className="px-6 py-3" data-label="주문 ID">
                          <span className="font-mono text-xs text-ink-soft">#{o.shortId}</span>
                        </td>
                        <td className="px-4 py-3 max-w-[200px] card-title">
                          {o.name && <div className="text-ink font-medium truncate">{o.name}</div>}
                          <div className="text-ink-soft text-xs truncate">{o.email}</div>
                        </td>
                        <td className="px-4 py-3 max-w-[180px]" data-label="상품 · 옵션">
                          <div>
                            <div className="text-ink truncate">{o.productName || '—'}</div>
                            {o.option && <div className="text-mark text-xs truncate">{o.option}</div>}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-ink font-medium tabular-nums" data-label="금액">
                          {formatMoney(o.amount, o.currency)}
                        </td>
                        <td className="px-4 py-3" data-label="상태">
                          <span className={`text-xs font-semibold px-2 py-1 rounded-full ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        {/* 결제방법 — 계좌이체 입금 대기 행에는 [결제 확인] 버튼 + 발급 방식 안내(지니워크=자동) */}
                        <td className="px-4 py-3" data-label="결제방법" onClick={(e) => e.stopPropagation()}>
                          {isBank ? (
                            <div className="flex flex-col gap-1.5 items-start">
                              <span className="text-xs font-semibold px-2 py-1 rounded-full text-info bg-info-soft whitespace-nowrap">계좌이체</span>
                              {o.status === 'pending_deposit' && (
                                <>
                                  <button
                                    onClick={() => confirmDeposit(o)}
                                    disabled={confirming === o.id}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-ok border border-ok/30 hover:bg-ok-soft disabled:opacity-50 px-2 py-1 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    {confirming === o.id ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                                    결제 확인
                                  </button>
                                  <span className="text-[10px] text-caution whitespace-nowrap">{o.productName.includes('지니워크') ? '확인 시 라이선스 자동 발급' : '라이선스 수동 발송 필요'}</span>
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-faint whitespace-nowrap">신용카드</span>
                          )}
                        </td>
                        <td className="px-4 py-3" data-label="결제 주기">
                          {o.period ? (
                            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${
                              o.period === 'annual'
                                ? 'text-info bg-info-soft border border-info/20'
                                : 'text-ink-soft bg-paper-shade border border-rule'
                            }`}>
                              {o.period === 'annual' ? '연간' : '월간'}
                            </span>
                          ) : (
                            <span className="text-ink-faint">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-faint whitespace-nowrap" data-label="날짜">{fmtDateTime(o.created_at)}</td>
                        <td className="px-4 py-3" data-label="만료일">
                          {o.expires_at ? (
                            <span className="text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap text-caution bg-caution-soft border border-caution/20">
                              {fmtDate(o.expires_at)}
                            </span>
                          ) : (
                            <span className="text-ink-faint">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* 페이지네이션 */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-3 border-t border-rule">
                <p className="text-xs text-ink-faint">
                  {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} / {filtered.length}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage === 1}
                    title="이전 페이지"
                    aria-label="이전 페이지"
                    className="p-1.5 rounded text-ink-faint hover:text-ink disabled:opacity-30 transition-colors"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  {pageNums.map((n) => (
                    <button
                      key={n}
                      onClick={() => setPage(n)}
                      className={`w-7 h-7 rounded text-xs font-medium transition-colors ${
                        n === safePage
                          ? 'bg-mark text-white'
                          : 'text-ink-faint hover:text-ink'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage === totalPages}
                    title="다음 페이지"
                    aria-label="다음 페이지"
                    className="p-1.5 rounded text-ink-faint hover:text-ink disabled:opacity-30 transition-colors"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </PageContainer>
  )
}
