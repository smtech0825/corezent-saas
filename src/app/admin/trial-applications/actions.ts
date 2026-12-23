'use server'

/**
 * @파일: admin/trial-applications/actions.ts
 * @설명: 체험 신청 목록 CSV 내보내기. 회원 CSV와 같은 규칙(반출 기록을 먼저 남기고, 실패하면 내보내지 않음).
 */

import { requireAdminOrThrow } from '@/lib/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatDateTimeKR } from '@/lib/datetime'
import { csvCell } from '@/lib/csv'
import { docTypesLabel, fetchTrialApplications, orgTypeLabel } from './query'

type ExportResult = { ok: true; csv: string; count: number } | { ok: false; reason: string }

/** 조회 한 번에 받을 수 있는 최대 줄 수(Supabase 기본 상한) */
const MAX_ROWS = 1000

const HEADER = [
  '신청일', '기관명', '소속 유형', '부서', '성함', '이메일', '주로 만드는 문서', '가장 오래 걸리는 업무',
  '희망 PC 대수', 'PC 환경', '휴대폰 인증', '체험 키 발급',
]

/**
 * @함수명: exportTrialApplicationsCsv
 * @설명: 체험 신청 전체를 엑셀에서 열리는 CSV로 만듭니다.
 */
export async function exportTrialApplicationsCsv(): Promise<ExportResult> {
  let actorId: string
  try {
    actorId = await requireAdminOrThrow()
  } catch {
    return { ok: false, reason: '관리자 권한을 확인하지 못했습니다. 다시 로그인해 주세요.' }
  }
  try {
    const { rows, total } = await fetchTrialApplications(0, MAX_ROWS - 1)
    // 잘린 파일을 「전체」로 오해하지 않게 거절한다
    if (rows.length < total) return { ok: false, reason: `신청이 ${total}건이라 한 번에 내보낼 수 없습니다(한 번에 ${MAX_ROWS}건까지).` }

    const { error } = await createAdminClient().from('admin_activity_log').insert({
      admin_user_id: actorId, action: 'trial_application.csv_export',
      target_type: 'trial_application_list', target_id: 'csv', detail: { count: rows.length },
    })
    if (error) {
      console.error('[trial-applications] CSV 반출 기록 실패:', error.message)
      return { ok: false, reason: '반출 기록을 남기지 못해 내보내기를 중단했습니다. 잠시 후 다시 시도해 주세요.' }
    }

    const lines = rows.map((r) => [
      formatDateTimeKR(r.submitted_at), r.org_name, orgTypeLabel(r), r.department, r.applicant_name, r.email,
      docTypesLabel(r), r.hardest_task ?? '', r.pc_count, r.pc_env,
      r.phone_verified_at ? '인증함' : '안 함', r.key_issued_at ? '발급됨' : '안 됨',
    ].map(csvCell).join(','))
    // 맨 앞 BOM : 엑셀에서 한글이 깨지지 않게
    return { ok: true, csv: `\uFEFF${[HEADER.map(csvCell).join(','), ...lines].join('\n')}`, count: rows.length }
  } catch (err) {
    console.error('[trial-applications] CSV 만들기 실패:', err instanceof Error ? err.message : String(err))
    return { ok: false, reason: '체험 신청 목록을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.' }
  }
}
