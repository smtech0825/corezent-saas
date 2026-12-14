'use client'

/**
 * @컴포넌트: LicenseTable
 * @설명: 관리자 라이선스 테이블 — 검색·필터·페이지네이션·회수(공용 확인창 5-8)
 */

import { useState, useMemo, useEffect, useRef } from 'react'
import { Search, ChevronLeft, ChevronRight, Ban } from 'lucide-react'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import SelectField from '@/components/common/SelectField'
import ActiveFilters, { replaceQuery, type FilterChip } from '../_components/ActiveFilters'

export interface License {
  id: string
  serialKey: string    // masked (XXXX-****-****-XXXX)
  email: string
  name: string
  productName: string
  option: string
  status: string       // 'active' | 'expired' | 'revoked'
  period: string | null  // 'monthly' | 'annual' | null
  renewalDate: string | null
  expiresAt: string | null
  createdAt: string
}

type FilterStatus = 'all' | 'active' | 'canceled' | 'expired'

const PAGE_SIZE = 15

// 갱신·만료 일시 — 날짜 + 시:분 (없으면 '—')
function fmtDateTime(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

function getStatusBadge(status: string) {
  switch (status) {
    case 'active':  return { label: '활성',     cls: 'text-ok bg-ok-soft border border-ok/20' }
    case 'revoked': return { label: '취소됨',   cls: 'text-danger bg-danger-soft border border-danger/20' }
    case 'expired': return { label: '만료됨',   cls: 'text-danger bg-danger-soft border border-danger/20' }
    default:        return { label: status,      cls: 'text-ink-soft bg-paper-shade border border-rule' }
  }
}

function getPeriodBadge(period: string | null) {
  if (!period) return null
  if (period === 'annual')
    return { label: '연간',  cls: 'text-info bg-info-soft border border-info/20' }
  return { label: '월간', cls: 'text-ink-soft bg-paper-shade border border-rule' }
}

interface Props {
  licenses: License[]
  /** 처음 걸 상태 조건 — 주소의 ?status= (검색어는 주소에 두지 않는다) */
  initialStatus?: FilterStatus
}

/** 상태 고르기 값 → 걸린 조건 칩 글자 */
const STATUS_LABEL: Record<FilterStatus, string> = { all: '전체', active: '활성', canceled: '취소됨', expired: '만료됨' }

export default function LicenseTable({ licenses, initialStatus = 'all' }: Props) {
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<FilterStatus>(initialStatus)
  const [page, setPage] = useState(1)
  const confirm = useConfirm()

  // 검색 디바운싱 400ms
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 400)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [search])

  // 필터 변경 시 첫 페이지로 + 상태를 주소에 남긴다(새로 고침·뒤로 가기에도 유지)
  useEffect(() => {
    setPage(1)
    replaceQuery({ status: filterStatus === 'all' ? '' : filterStatus })
  }, [filterStatus])

  // 필터링
  const filtered = useMemo(() => {
    return licenses.filter((l) => {
      if (debouncedSearch) {
        const q = debouncedSearch.toLowerCase()
        if (!l.email.toLowerCase().includes(q) && !l.name.toLowerCase().includes(q)) return false
      }
      if (filterStatus === 'active'   && l.status !== 'active')  return false
      if (filterStatus === 'canceled' && l.status !== 'revoked') return false
      if (filterStatus === 'expired'  && l.status !== 'expired') return false
      return true
    })
  }, [licenses, debouncedSearch, filterStatus])

  // 페이지네이션
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  /** 회수 — 공용 확인창 안에서 실행, 실패하면 창을 닫지 않고 사유를 보여 준다 */
  async function handleRevoke(l: License) {
    const ok = await confirm({
      title: '이 키를 회수할까요?',
      rows: [
        { label: '키', value: l.serialKey, mono: true },
        { label: '회원', value: l.email || l.name || '—' },
        { label: '제품', value: [l.productName, l.option].filter(Boolean).join(' · ') || '—' },
      ],
      body: '회수하면 고객이 이 키로 바로 쓸 수 없게 되고, 결제사 쪽 키도 함께 꺼집니다. 되돌릴 수 없습니다.',
      action: '이 키 회수',
      danger: true,
      run: async () => {
        try {
          const res = await fetch('/api/admin/licenses/revoke', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: l.id }),
          })
          if (res.ok) return null
          const data = await res.json().catch(() => ({}))
          return (data as { error?: string }).error ?? '라이선스 회수에 실패했습니다'
        } catch {
          return '네트워크 오류입니다. 다시 시도해 주세요.'
        }
      },
    })
    // 성공 → 페이지 새로고침
    if (ok) window.location.reload()
  }

  return (
    <PageContainer variant="admin" className="space-y-6">
      {/* 헤더 */}
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">구매 기록</h1>
        <p className="text-sm text-ink-soft mt-1">총 {licenses.length}개의 라이선스</p>
      </div>

      {/* 검색 + 필터 */}
      <div className="flex flex-col sm:flex-row gap-3">
        {/* 상태 필터 드롭다운 */}
        <SelectField
          size="md"
          wrapperClassName="sm:w-40 shrink-0"
          aria-label="라이선스 상태 필터"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as FilterStatus)}
        >
          <option value="all">전체 상태</option>
          <option value="active">활성</option>
          <option value="canceled">취소됨</option>
          <option value="expired">만료됨</option>
        </SelectField>

        {/* 이메일 검색바 */}
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="이름 또는 이메일로 검색..."
              aria-label="검색"
            className="w-full bg-paper border border-rule text-ink text-sm rounded-xl pl-9 pr-4 py-2.5 placeholder:text-ink-faint focus:outline-none focus:border-mark"
          />
        </div>
      </div>

      {/* 걸린 조건 — 조건이 없으면 안 보인다 */}
      <ActiveFilters
        chips={[
          ...(filterStatus !== 'all' ? [{ label: STATUS_LABEL[filterStatus], onClear: () => setFilterStatus('all') }] : []),
          ...(debouncedSearch.trim() ? [{ label: `검색 "${debouncedSearch.trim()}"`, onClear: () => { setSearch(''); setDebouncedSearch('') } }] : []),
        ] satisfies FilterChip[]}
        count={filtered.length}
        onClearAll={() => { setFilterStatus('all'); setSearch(''); setDebouncedSearch('') }}
      />

      {/* 테이블 */}
      <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState message="라이선스가 없습니다." />
        ) : (
          <div className="overflow-x-auto">
            {/* table-cards — 휴대폰 폭에서는 줄마다 카드(globals.css, 수정계획 5-12) */}
            <table className="w-full text-sm min-w-[800px] table-cards">
              <thead>
                <tr className="border-b border-rule">
                  <th className="text-left px-6 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">시리얼 키</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">제품</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">사용자</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">상태</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">결제 주기</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">갱신일</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">만료일</th>
                  <th className="text-left px-4 py-3 text-xs text-ink-faint font-medium whitespace-nowrap">작업</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((l) => {
                  const badge       = getStatusBadge(l.status)
                  const periodBadge = getPeriodBadge(l.period)
                  return (
                    <tr key={l.id} className="border-b border-rule/50 hover:bg-paper-shade transition-colors">
                      <td className="px-6 py-3" data-label="시리얼 키">
                        <span className="font-mono text-xs text-ink-soft whitespace-nowrap">{l.serialKey}</span>
                      </td>
                      <td className="px-4 py-3 max-w-[160px]" data-label="제품">
                        <div>
                          <div className="text-ink text-sm truncate">{l.productName || '—'}</div>
                          {l.option && <div className="text-mark text-xs truncate">{l.option}</div>}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[200px] card-title">
                        {l.name && <div className="text-ink text-sm truncate">{l.name}</div>}
                        <div className="text-ink-soft text-xs truncate">{l.email}</div>
                      </td>
                      <td className="px-4 py-3" data-label="상태">
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3" data-label="결제 주기">
                        {periodBadge ? (
                          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${periodBadge.cls}`}>
                            {periodBadge.label}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-faint">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-faint whitespace-nowrap text-xs" data-label="갱신일">{fmtDateTime(l.renewalDate)}</td>
                      <td className="px-4 py-3 text-ink-faint whitespace-nowrap text-xs" data-label="만료일">{fmtDateTime(l.expiresAt)}</td>
                      <td className="px-4 py-3" data-label="작업">
                        {l.status !== 'revoked' ? (
                          <button
                            onClick={() => handleRevoke(l)}
                            className="inline-flex items-center gap-1.5 text-xs text-danger hover:brightness-95 border border-danger/20 hover:border-danger/40 px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Ban size={11} />
                            회수
                          </button>
                        ) : (
                          <span className="text-xs text-ink-faint">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 페이지네이션 */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-rule">
            <span className="text-xs text-ink-faint">
              {filtered.length}개 결과 · {page} / {totalPages} 페이지
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                title="이전 페이지"
                aria-label="이전 페이지"
                className="p-1.5 rounded-lg border border-rule text-ink-faint hover:text-ink hover:border-mark/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                title="다음 페이지"
                aria-label="다음 페이지"
                className="p-1.5 rounded-lg border border-rule text-ink-faint hover:text-ink hover:border-mark/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

    </PageContainer>
  )
}
