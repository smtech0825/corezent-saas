/**
 * @파일: admin/inquiries/page.tsx
 * @설명: 비회원 문의·기관 견적 요청 열람 (읽기 전용).
 *        공개 문의 폼(/contact)과 기관 견적 폼(/public-sector)이 저장하는 inquiries
 *        테이블을 보여준다. 지금까지는 메일이 유일한 통로라 메일이 한 번 실패하면
 *        그 문의를 영원히 볼 수 없었다.
 *        회원 문의는 별개 데이터(support_tickets)로 /admin/support 에서 본다.
 *        답변 표시(수정계획 5-6, 마이그레이션 072): 답장은 메일로 보내고 [답변함으로 표시]를 누른다.
 *        answered_at이 있고 answered_by가 비었으면 = 이 기능 전에 들어온 문의(「적용 전 문의」).
 *        답변 필터(?answer=no|yes)·검색(?q= 메일·제목·내용)은 주소에 담겨 쪽을 넘겨도 유지된다.
 *        일괄 답변함(수정계획 5-14): 답변 안 함인 줄에만 체크칸. 그런 줄이 없으면 체크칸도 위 줄도 없다.
 */

import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdminOrThrow } from '@/lib/require-admin'
import Pagination from '@/components/common/Pagination'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import { parsePageParam } from '@/lib/validate'
import { FilterPills, makeListHref, firstParam } from '../_components/ListFilterParts'
import { toLike } from '../gw-keys/_lib/keyQuery'
import AnswerControls from './AnswerControls'
import BulkScope from '../_components/BulkScope'
import { markInquiriesAnswered } from './actions'

export const dynamic = 'force-dynamic'

export const metadata = { title: '비회원 문의' }

const PAGE_SIZE = 20

interface InquiryRow {
  id: string
  email: string
  subject: string
  message: string
  attachment_name: string | null
  created_at: string
  answered_at: string | null
  answered_by: string | null
}

const BASE_PATH = '/admin/inquiries'
const ANSWER_OPTIONS = [
  { value: '', label: '전체' },
  { value: 'no', label: '답변 안 함' },
  { value: 'yes', label: '답변함' },
]

/** 답변 배지 — 적용 전 문의는 날짜 대신 그 사실을 적는다 */
function AnswerBadge({ r }: { r: InquiryRow }) {
  if (!r.answered_at) {
    return <span className="text-xs font-semibold px-2 py-0.5 rounded-full text-caution bg-caution-soft whitespace-nowrap">답변 안 함</span>
  }
  const when = r.answered_by
    ? new Date(r.answered_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })
    : '적용 전 문의'
  return <span className="text-xs font-semibold px-2 py-0.5 rounded-full text-ok bg-ok-soft whitespace-nowrap">답변함 · {when}</span>
}

/**
 * @함수명: fmtDateTime
 * @설명: 접수 일시를 한국어 짧은 형식으로 표시합니다.
 * @매개변수: d - ISO 날짜 문자열
 * @반환값: 표시용 문자열
 */
function fmtDateTime(d: string): string {
  return new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/**
 * @함수명: InquiriesPage
 * @설명: 문의 목록을 최신순으로 보여줍니다. 제목을 누르면 전체 내용이 펼쳐집니다.
 * @매개변수: searchParams - page(페이지 번호)
 * @반환값: 문의 목록 화면
 */
export default async function InquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[]; answer?: string | string[]; q?: string | string[] }>
}) {
  // 페이지 본문도 스스로 관리자 여부를 확인한다(레이아웃 통과에만 기대지 않는다).
  await requireAdminOrThrow()

  const sp = await searchParams
  const page = parsePageParam(firstParam(sp.page))
  const offset = (page - 1) * PAGE_SIZE
  const answer = ['no', 'yes'].includes(firstParam(sp.answer)) ? firstParam(sp.answer) : ''
  const q = firstParam(sp.q).trim().slice(0, 80)
  const like = toLike(q)
  const params = { answer, q }

  const adminClient = createAdminClient()
  let query = adminClient
    .from('inquiries')
    .select('id, email, subject, message, attachment_name, created_at, answered_at, answered_by', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1)
  if (answer === 'no') query = query.is('answered_at', null)
  if (answer === 'yes') query = query.not('answered_at', 'is', null)
  if (like) query = query.or(`email.ilike.%${like}%,subject.ilike.%${like}%,message.ilike.%${like}%`)
  const [{ data, count, error }, unanswered] = await Promise.all([
    query,
    adminClient.from('inquiries').select('id', { count: 'exact', head: true }).is('answered_at', null),
  ])

  const rows = (data ?? []) as InquiryRow[]
  const total = count ?? 0
  const anyOpen = rows.some((r) => !r.answered_at)
  const options = ANSWER_OPTIONS.map((o) =>
    o.value === 'no' && !unanswered.error ? { ...o, label: `답변 안 함 ${unanswered.count ?? 0}` } : o)

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">비회원 문의</h1>
        <p className="text-sm text-ink-soft mt-1">
          홈페이지 문의 폼으로 들어온 내용입니다. 답장은 메일로 보내고, 보낸 뒤 [답변함으로 표시]를 눌러 두세요.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <FilterPills basePath={BASE_PATH} label="답변" options={options} current={answer} paramKey="answer" params={params} />
        <form action={BASE_PATH} className="flex items-center gap-1.5">
          {answer && <input type="hidden" name="answer" value={answer} />}
          <input type="search" name="q" defaultValue={q} placeholder="메일·제목·내용 검색" aria-label="비회원 문의 검색"
            className="w-56 bg-paper border border-rule rounded-full px-3 py-1 text-xs text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark" />
          <button type="submit"
            className="px-2.5 py-1 rounded-full text-xs border border-rule text-ink-soft hover:text-ink hover:border-mark/40 transition-colors cursor-pointer">
            찾기
          </button>
        </form>
      </div>

      {error ? (
        <div className="border border-caution/20 bg-caution-soft rounded-card p-5 text-sm text-caution">
          문의 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
        </div>
      ) : rows.length === 0 ? (
        <EmptyState boxed message={answer || q ? '조건에 맞는 문의가 없습니다.' : '접수된 문의가 없습니다.'} />
      ) : (
        <BulkScope buttonLabel="선택한 문의 답변함으로 표시" doneText="답변함으로 표시했습니다"
          note="답장 메일은 따로 보내 주세요 · 이미 답변함인 문의는 체크할 수 없어요" run={markInquiriesAnswered}>
        <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
          {anyOpen && (
            <label className="px-5 py-2.5 border-b border-rule flex items-center gap-3 text-xs text-ink-soft bg-paper cursor-pointer">
              <input type="checkbox" data-bulk-all="" className="size-4 accent-mark cursor-pointer" />
              이 쪽의 「답변 안 함」 모두 선택
            </label>
          )}
          {rows.map((r) => (
            <details key={r.id} className="border-b border-rule last:border-0 group">
              <summary className="px-5 py-4 cursor-pointer hover:bg-paper-shade has-[input:checked]:bg-mark/5 transition-colors list-none">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                  {anyOpen && (r.answered_at
                    ? <span className="w-4 shrink-0" aria-hidden="true" />
                    : <input type="checkbox" data-bulk-id={r.id} aria-label={`선택: ${r.subject}`} className="size-4 shrink-0 mt-0.5 accent-mark cursor-pointer" />)}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{r.subject}</p>
                    <p className="text-xs text-ink-faint mt-1 truncate">
                      {r.email}
                      {r.attachment_name && <span className="ml-2">· 첨부 {r.attachment_name}</span>}
                    </p>
                  </div>
                  </div>
                  <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3 shrink-0">
                    <AnswerBadge r={r} />
                    <span className="text-xs text-ink-faint whitespace-nowrap">{fmtDateTime(r.created_at)}</span>
                  </span>
                </div>
              </summary>
              <div className="px-5 pb-5 pt-1">
                <p className="text-sm text-ink-soft leading-relaxed whitespace-pre-wrap break-words">
                  {r.message}
                </p>
                {/* 같은 메일의 회원·키를 바로 찾는 링크 — 비회원도 회원 메일과 같은 경우가 있다(2026-12-14 수정계획 5-7) */}
                <p className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <AnswerControls id={r.id} email={r.email} subject={r.subject} answered={Boolean(r.answered_at)} />
                  <span className="text-ink-faint mx-1" aria-hidden="true">|</span>
                  <Link href={`/admin/users?q=${encodeURIComponent(r.email)}`} className="text-pen border border-pen/30 hover:border-pen/60 rounded-lg px-2.5 py-1.5 transition-colors">이 메일로 회원 찾기 →</Link>
                  <Link href={`/admin/gw-keys?q=${encodeURIComponent(r.email)}`} className="text-pen border border-pen/30 hover:border-pen/60 rounded-lg px-2.5 py-1.5 transition-colors">이 메일로 키 찾기 →</Link>
                </p>
              </div>
            </details>
          ))}
        </div>
        </BulkScope>
      )}

      <Pagination
        page={page}
        total={total}
        pageSize={PAGE_SIZE}
        buildHref={(p) => makeListHref(BASE_PATH, params, { page: String(p) })}
      />
    </PageContainer>
  )
}
