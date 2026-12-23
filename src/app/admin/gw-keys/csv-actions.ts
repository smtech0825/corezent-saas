'use server'

/**
 * @파일: admin/gw-keys/csv-actions.ts
 * @설명: 키 목록·기관 계약 CSV 내보내기(2026-12-14 수정계획 5-11). 회원 CSV(users/actions.exportUsersCsv)와 같은 방식:
 *        관리자 확인 → 화면과 같은 조건 전체 조회(상한을 넘으면 거부) → 반출 기록이 먼저 성공해야만 내보냄.
 *        ★ 키는 앞 8자만 넣는다(키 전체는 앱 인증에 쓰는 비밀값). 기관 CSV에는 담당자 이름·메일·전화를 넣지 않는다.
 *        조건 값은 화면 그대로 받되(브라우저가 돌려보내는 값이라) 서버에서 다시 검사한다.
 */

import { requireAdminOrThrow } from '@/lib/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { csvCell } from '@/lib/csv'
import { gwClient, GW_ENV_MISSING, KEY_COLUMNS, type KeyRow } from './_lib/gwDb'
import { filteredKeys, maskTrialSearch, parseKeyFilter, TEST_LIKE } from './_lib/keyQuery'
import { keyState, keyKind, kstYmd, tierPcCount, KEY_STATE_VIEW, KEY_KIND_LABEL } from './_lib/keyRules'
import { orgFilters, parseOrgFilter } from '@/app/admin/gw-orgs/_lib/orgQuery'
import { ORG_STATUS_VIEW } from '@/app/admin/gw-orgs/_lib/orgRow'

/** 내보내기 결과 — 회원 CSV와 같은 모양 */
export type ListCsvResult =
  | { ok: true; csv: string; count: number }
  | { ok: false; reason: string }

/** 한 번에 내보낼 수 있는 줄 수(DB 한 번 조회 상한) — 넘으면 잘라 내보내지 않고 거부한다 */
const CAP = 1000
const DENIED: ListCsvResult = { ok: false, reason: '관리자 권한을 확인하지 못했습니다. 다시 로그인해 주세요.' }
const LOG_FAILED: ListCsvResult = { ok: false, reason: '반출 기록을 남기지 못해 내보내기를 중단했습니다. 잠시 후 다시 시도해 주세요.' }

/** 키 앞 8자만 */
const head8 = (key: string) => (key.length > 8 ? `${key.slice(0, 8)}…` : key)
/** 기록에 남길 검색어 — 키처럼 생긴 긴 값은 앞 8자만(키 전체를 기록에 남기지 않는다) */
const qForLog = (q: string) => (q.length > 8 && /^[A-Za-z0-9-]+$/.test(q) ? head8(q) : q) || null
/** CSV 한 줄 */
const line = (cells: string[]) => cells.map(csvCell).join(',')

/**
 * @함수명: logExport
 * @설명: 반출 기록을 남깁니다. 실패하면 false — 그때는 내보내지 않습니다(누가 언제 무엇을 내보냈는지 없이는 안 나감).
 */
async function logExport(actorId: string, action: string, targetType: string, detail: Record<string, unknown>): Promise<boolean> {
  try {
    const { error } = await createAdminClient().from('admin_activity_log').insert({
      admin_user_id: actorId, action, target_type: targetType, target_id: 'csv', detail,
    })
    if (error) console.error('[csv] 반출 기록 실패:', error.message)
    return !error
  } catch (err) {
    console.error('[csv] 반출 기록 예외:', err instanceof Error ? err.message : String(err))
    return false
  }
}

/**
 * @함수명: exportKeysCsv
 * @설명: 키 목록 화면과 같은 조건(구분·상태·발급 월·검색·시험 키 보기)의 키를 CSV로 만듭니다.
 *        칸 = 키(앞 8자)·상태·구분·구매자 메일·만료일·등록 PC·발급일.
 * @매개변수: input - 화면의 조건 값
 */
export async function exportKeysCsv(input: { kind?: string; state?: string; month?: string; q?: string; test?: string }): Promise<ListCsvResult> {
  let actorId: string
  try { actorId = await requireAdminOrThrow() } catch { return DENIED }
  const gw = gwClient()
  if (!gw) return { ok: false, reason: GW_ENV_MISSING }

  const { kind, state, month, q, like, showTest } = parseKeyFilter(input)
  let query = filteredKeys(gw, `${KEY_COLUMNS}, gw_org_licenses(org_name), hwid_mapping(count)`, false, { kind, state, month, like })
    .order('id', { ascending: false })
  if (!showTest) query = query.not('license_key', 'like', TEST_LIKE)
  const { data, count, error } = await query.range(0, CAP - 1)
  if (error) {
    console.error('[gw-keys] CSV 조회 실패:', error.message)
    return { ok: false, reason: '키 목록을 조회하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
  }
  type Row = KeyRow & { gw_org_licenses: { org_name: string } | { org_name: string }[] | null; hwid_mapping: { count: number }[] | null }
  const rows = (data ?? []) as unknown as Row[]
  if ((count ?? 0) > rows.length) {
    return { ok: false, reason: `키가 ${(count ?? 0).toLocaleString('ko-KR')}개라 한 번에 내보낼 수 없습니다(한 번에 ${CAP.toLocaleString('ko-KR')}개까지). 조건으로 범위를 좁혀 주세요.` }
  }

  if (!(await logExport(actorId, 'license.csv_export', 'license_list', { kind: kind || null, state: state || null, month: month || null, q: qForLog(await maskTrialSearch(gw, q)), test: showTest, count: rows.length }))) {
    return LOG_FAILED
  }

  const now = new Date()
  const lines = rows.map((r) => {
    const org = Array.isArray(r.gw_org_licenses) ? r.gw_org_licenses[0] : r.gw_org_licenses
    const pcs = r.hwid_mapping?.[0]?.count ?? 0
    const limit = tierPcCount(r.tier)
    return line([
      head8(r.license_key),
      KEY_STATE_VIEW[keyState(r.is_active, r.expires_at, now)].label,
      KEY_KIND_LABEL[keyKind(r.license_key, r.source, Boolean(org))] + (org ? ` · ${org.org_name}` : ''),
      r.buyer_email ?? '',
      r.expires_at ? kstYmd(r.expires_at) : '기한 없음',
      limit !== null ? `${pcs}/${limit}` : String(pcs),
      kstYmd(r.issued_at),
    ])
  })
  const header = line(['키(앞 8자)', '상태', '구분', '구매자 메일', '만료일', '등록 PC', '발급일'])
  // ﻿ = UTF-8 BOM — 엑셀 한글 깨짐 방지
  return { ok: true, csv: '﻿' + [header, ...lines].join('\n'), count: rows.length }
}

/**
 * @함수명: exportOrgsCsv
 * @설명: 기관 계약 화면과 같은 조건(상태·검색·시험 키 보기)의 기관을 CSV로 만듭니다.
 *        칸 = 기관명·상태·PC 수·계약 시작일·계약 종료일. 담당자 연락처는 넣지 않는다(대표님 결정 2026-12-14).
 * @매개변수: input - 화면의 조건 값
 */
export async function exportOrgsCsv(input: { status?: string; q?: string; test?: string }): Promise<ListCsvResult> {
  let actorId: string
  try { actorId = await requireAdminOrThrow() } catch { return DENIED }
  const gw = gwClient()
  if (!gw) return { ok: false, reason: GW_ENV_MISSING }

  const { status, q, like, showTest } = parseOrgFilter(input)
  let query = orgFilters(gw, 'org_name, status, pc_count, contract_start, contract_end', false, status, like)
    .order('issued_at', { ascending: false })
  if (!showTest) query = query.not('license_key', 'like', TEST_LIKE)
  const { data, count, error } = await query.range(0, CAP - 1)
  if (error) {
    console.error('[gw-orgs] CSV 조회 실패:', error.message)
    return { ok: false, reason: '기관 목록을 조회하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
  }
  const rows = (data ?? []) as unknown as { org_name: string; status: string; pc_count: number; contract_start: string | null; contract_end: string | null }[]
  if ((count ?? 0) > rows.length) {
    return { ok: false, reason: `기관이 ${(count ?? 0).toLocaleString('ko-KR')}곳이라 한 번에 내보낼 수 없습니다. 조건으로 범위를 좁혀 주세요.` }
  }

  if (!(await logExport(actorId, 'org_license.csv_export', 'org_license_list', { status: status || null, q: qForLog(q), test: showTest, count: rows.length }))) {
    return LOG_FAILED
  }

  const lines = rows.map((r) => line([
    r.org_name,
    ORG_STATUS_VIEW[r.status]?.label ?? r.status,
    String(r.pc_count),
    r.contract_start ?? '',
    r.contract_end ?? '',
  ]))
  const header = line(['기관명', '상태', 'PC 수', '계약 시작일', '계약 종료일'])
  return { ok: true, csv: '﻿' + [header, ...lines].join('\n'), count: rows.length }
}
