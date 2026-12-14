/**
 * @파일: admin/gw-orgs/_lib/orgQuery.ts
 * @설명: 기관 계약 목록 조회 조건 — 화면과 CSV 내보내기가 같은 조건을 쓰도록 한 곳에 둔다
 *        (2026-12-14 수정계획 5-11에서 page.tsx에서 옮겨 옴. 동작은 그대로). 서버 전용.
 */

import 'server-only'
import type { GwClient } from '@/app/admin/gw-keys/_lib/gwDb'
import { toLike } from '@/app/admin/gw-keys/_lib/keyQuery'
import { ORG_STATUS_OPTIONS } from './orgRow'

/**
 * @함수명: parseOrgFilter
 * @설명: 주소나 요청으로 받은 값을 검사해 목록 조건으로 만듭니다. 모르는 상태 값은 「전체」로 둡니다.
 */
export function parseOrgFilter(raw: { status?: string; q?: string; test?: string }) {
  const status = ORG_STATUS_OPTIONS.some((o) => o.value === raw.status) ? (raw.status as string) : ''
  const q = (raw.q ?? '').trim().slice(0, 80)
  return { status, q, like: toLike(q), showTest: raw.test === '1' }
}

/**
 * @함수명: orgFilters
 * @설명: 상태·검색어 조건을 건 기관 표 조회를 만듭니다(목록·시험 키 수 세기·CSV 공용).
 */
export function orgFilters(gw: GwClient, select: string, head: boolean, status: string, like: string) {
  let query = gw.from('gw_org_licenses').select(select, { count: 'exact', head })
  if (status) query = query.eq('status', status)
  if (like) {
    query = query.or(
      `org_name.ilike.%${like}%,license_key.ilike.%${like}%,contact_email.ilike.%${like}%,contact_name.ilike.%${like}%,biz_reg_no.ilike.%${like}%`,
    )
  }
  return query
}
