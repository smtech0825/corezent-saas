/**
 * @파일: admin/trial-applications/query.ts
 * @설명: 체험 신청 목록 조회. 화면과 CSV가 같은 조건과 칸을 쓴다. 신청서를 낸 회원만 나온다.
 *        서버 전용(관리자 확인은 부르는 쪽에서 먼저 한다).
 */

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

export interface TrialApplicationRow {
  user_id: string
  submitted_at: string
  org_name: string
  org_type: string
  org_type_other: string | null
  /** 여기부터 null인 칸은 선택 문항이다(선택 동의를 하지 않았거나 답하지 않음) */
  department: string | null
  applicant_name: string
  email: string
  doc_types: string[] | null
  doc_other: string | null
  hardest_task: string | null
  pc_count: string | null
  pc_env: string
  key_issued_at: string | null
}

/**
 * @함수명: fetchTrialApplications
 * @설명: 신청일이 최근인 순서로 읽습니다.
 * @매개변수: from, to - 가져올 줄 범위(0부터, to 포함)
 */
export async function fetchTrialApplications(from: number, to: number): Promise<{ rows: TrialApplicationRow[]; total: number }> {
  const { data, count, error } = await createAdminClient()
    .from('trial_applications')
    .select('user_id, submitted_at, org_name, org_type, org_type_other, department, applicant_name, email, doc_types, doc_other, hardest_task, pc_count, pc_env, key_issued_at', { count: 'exact' })
    .not('submitted_at', 'is', null)
    .order('submitted_at', { ascending: false })
    .range(from, to)
  if (error) throw new Error(error.message)
  return { rows: (data ?? []) as TrialApplicationRow[], total: count ?? 0 }
}

/** 「기타」의 직접 입력을 붙인 소속 유형 */
export const orgTypeLabel = (r: TrialApplicationRow): string => (r.org_type_other ? `${r.org_type} (${r.org_type_other})` : r.org_type)

/** 「기타」의 직접 입력을 붙인 문서 목록 */
export const docTypesLabel = (r: TrialApplicationRow): string => `${(r.doc_types ?? []).join(', ')}${r.doc_other ? ` (${r.doc_other})` : ''}`
