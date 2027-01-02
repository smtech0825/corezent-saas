/**
 * @파일: admin/trial-applications/page.tsx
 * @설명: 무료 체험 신청 목록(trial_applications). 견적 요청 화면과 같은 펼침 목록이다.
 */

import { requireAdminPage } from '@/lib/require-admin'
import { parsePageParam } from '@/lib/validate'
import { formatDateTimeKR } from '@/lib/datetime'
import Pagination from '@/components/common/Pagination'
import PageContainer from '@/components/common/PageContainer'
import EmptyState from '@/components/common/EmptyState'
import ListCsvButton from '../_components/ListCsvButton'
import { exportTrialApplicationsCsv } from './actions'
import { docTypesLabel, fetchSourceCounts, fetchTrialApplications, orgTypeLabel, SOURCE_MIN_TOTAL, type TrialApplicationRow } from './query'

export const dynamic = 'force-dynamic'

export const metadata = { title: '체험 신청' }

const PAGE_SIZE = 20

/** 펼친 내용 한 줄 */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="text-ink-faint shrink-0 w-28">{label}</span>
      <span className="text-ink-soft break-words min-w-0 whitespace-pre-wrap">{value}</span>
    </div>
  )
}

/** 끝났는지 보여 주는 작은 표시 */
function StepBadge({ done, yes, no }: { done: boolean; yes: string; no: string }) {
  return (
    <span className={`text-xs font-semibold px-2 py-1 rounded-full whitespace-nowrap ${done ? 'text-ok bg-ok-soft' : 'text-caution bg-caution-soft'}`}>
      {done ? yes : no}
    </span>
  )
}

export default async function TrialApplicationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdminPage()
  const page = parsePageParam((await searchParams).page)
  const offset = (page - 1) * PAGE_SIZE

  let rows: TrialApplicationRow[] = []
  let total = 0
  let failed = false
  try {
    ;({ rows, total } = await fetchTrialApplications(offset, offset + PAGE_SIZE - 1))
  } catch (err) {
    console.error('[trial-applications] 목록 조회 실패:', err instanceof Error ? err.message : String(err))
    failed = true
  }
  const seen = await fetchSourceCounts().catch((err) => {
    console.error('[trial-applications] 본 곳 숫자 조회 실패:', err instanceof Error ? err.message : String(err))
    return null
  })

  return (
    <PageContainer variant="admin" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink font-serif">체험 신청</h1>
          <p className="text-sm text-ink-soft mt-1">무료 체험 신청서입니다. 행을 누르면 전체 답이 보입니다. 신청 뒤 1년이 지나면 자동으로 지워집니다.</p>
        </div>
        {total > 0 && (
          <ListCsvButton
            title="체험 신청을 CSV로 내보낼까요?"
            rows={[{ label: '대상', value: `${total}건` }]}
            body="개인정보(성함·이메일)가 담긴 파일입니다. 내려받은 파일의 보관·삭제에 유의해 주세요. 누가 언제 내보냈는지 기록이 남습니다."
            filename="corezent-trial-applications"
            unit="건을"
            run={exportTrialApplicationsCsv}
          />
        )}
      </div>

      <section className="border border-rule bg-paper-raised rounded-card p-5">
        <h2 className="text-sm font-semibold text-ink">어디서 보셨나요</h2>
        <p className="text-xs text-ink-faint mt-1">처음 신청할 때 고른 곳의 누적 숫자입니다. 누가 골랐는지는 저장하지 않습니다.</p>
        {seen ? (
          <div className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-3">
            {seen.sources?.map((s) => <DetailRow key={s.source} label={s.source} value={String(s.total)} />)}
            <DetailRow label="합계" value={String(seen.sum)} />
            {!seen.sources && <DetailRow label="곳별 숫자" value={`${SOURCE_MIN_TOTAL}건이 모이면 보입니다`} />}
          </div>
        ) : (
          <p className="text-sm text-caution mt-3">숫자를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
        )}
      </section>

      {failed ? (
        <div className="border border-caution/20 bg-caution-soft rounded-card p-5 text-sm text-caution">체험 신청 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>
      ) : rows.length === 0 ? (
        <EmptyState boxed message="받은 체험 신청이 없습니다." />
      ) : (
        <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
          {rows.map((r) => (
            <details key={r.user_id} className="border-b border-rule last:border-0">
              <summary className="px-5 py-4 cursor-pointer hover:bg-paper-shade transition-colors list-none">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{r.org_name}<span className="text-ink-faint font-normal">{r.department ? ` · ${r.department}` : ''} · {r.applicant_name}</span></p>
                    <p className="text-xs text-ink-faint mt-1 truncate">{orgTypeLabel(r)} · {r.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                    <StepBadge done={!!r.key_issued_at} yes="키 발급됨" no="키 발급 전" />
                    <span className="text-xs text-ink-faint whitespace-nowrap">{formatDateTimeKR(r.submitted_at)}</span>
                  </div>
                </div>
              </summary>
              <div className="px-5 pb-5 pt-1 space-y-1.5">
                <DetailRow label="주로 만드는 문서" value={docTypesLabel(r) || '답 없음'} />
                <DetailRow label="오래 걸리는 업무" value={r.hardest_task ?? '답 없음'} />
                <DetailRow label="희망 PC 대수" value={r.pc_count ?? '답 없음'} />
                <DetailRow label="PC 환경" value={r.pc_env} />
                <DetailRow label="피드백 조건" value="동의함" />
              </div>
            </details>
          ))}
        </div>
      )}

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} buildHref={(p) => `/admin/trial-applications?page=${p}`} />
    </PageContainer>
  )
}
