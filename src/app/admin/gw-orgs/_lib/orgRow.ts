/**
 * @파일: admin/gw-orgs/_lib/orgRow.ts
 * @설명: 기관 라이선스 표(gw_org_licenses) 한 줄의 모양과, 화면 입력 ↔ 저장 값 변환.
 *        ★ 값 해석은 기관 발급 정본(org-license/_lib/orgLicenseSql.ts의 v·n)을 그대로 쓴다 —
 *          발급할 때와 수정할 때 같은 글자가 다른 값으로 저장되면 안 된다(사본 금지).
 *        순수 계산만 한다(DB를 읽고 쓰지 않는다) — 서버·화면 양쪽에서 쓴다.
 */

import { type OrgLicenseInput, v, n } from '@/app/admin/org-license/_lib/orgLicenseSql'

/** gw_org_licenses의 칸 22개 — 표에 있는 순서 그대로(2026-12-08 실측) */
export const ORG_COLUMNS = [
  'license_key', 'org_name', 'biz_reg_no', 'contact_name', 'contact_phone', 'contact_email', 'contract_doc_no',
  'pc_count', 'contract_start', 'contract_end', 'status', 'issued_at', 'issuer_note',
  'base_package_krw', 'extra_package_krw', 'extra_months_left', 'extra_base_month', 'credit_start_month',
  'ai_workspace_id', 'workspace_limit_usd', 'fx_krw_per_usd', 'updated_at',
] as const
export type OrgColumn = (typeof ORG_COLUMNS)[number]

/** 칸 이름 옆에 붙일 한글 설명 — 목록·상세가 함께 쓴다 */
export const ORG_COLUMN_LABEL: Record<OrgColumn, string> = {
  license_key: '라이선스 키', org_name: '기관명', biz_reg_no: '사업자등록번호', contact_name: '담당자 이름',
  contact_phone: '담당자 연락처', contact_email: '담당자 메일', contract_doc_no: '계약 문서 번호',
  pc_count: '계약 PC 수', contract_start: '계약 시작일', contract_end: '계약 종료일', status: '상태',
  issued_at: '발급', issuer_note: '발급자 메모', base_package_krw: '기본 패키지 연 총액',
  extra_package_krw: '추가 패키지 총액', extra_months_left: '추가분 남은 개월', extra_base_month: '추가분 기준 달',
  credit_start_month: '크레딧 시작 월', ai_workspace_id: 'AI 워크스페이스 ID', workspace_limit_usd: '워크스페이스 한도(달러)',
  fx_krw_per_usd: '환율(원/달러)', updated_at: '마지막 수정',
}

export interface OrgRow {
  license_key: string
  org_name: string
  biz_reg_no: string | null
  contact_name: string | null
  contact_phone: string | null
  contact_email: string | null
  contract_doc_no: string | null
  pc_count: number
  contract_start: string | null
  contract_end: string | null
  status: string
  issued_at: string
  issuer_note: string | null
  base_package_krw: number
  extra_package_krw: number
  extra_months_left: number
  extra_base_month: string | null
  credit_start_month: string | null
  ai_workspace_id: string | null
  workspace_limit_usd: number | null
  fx_krw_per_usd: number
  updated_at: string
}

/** 상태 칸에 넣을 수 있는 값 — DB CHECK와 같은 네 가지 */
export const ORG_STATUS_OPTIONS = [
  { value: 'active', label: 'active (정상)' },
  { value: 'suspended', label: 'suspended (정지)' },
  { value: 'unpaid', label: 'unpaid (미납)' },
  { value: 'terminated', label: 'terminated (해지)' },
] as const
/** 상태 값의 한글 이름과 색 — 목록 화면용(값이 네 가지 밖이면 원래 값을 그대로 보인다) */
export const ORG_STATUS_VIEW: Record<string, { label: string; cls: string }> = {
  active: { label: '정상', cls: 'text-ok bg-ok-soft border border-ok/20' },
  suspended: { label: '정지', cls: 'text-caution bg-caution-soft border border-caution/20' },
  unpaid: { label: '미납', cls: 'text-caution bg-caution-soft border border-caution/20' },
  terminated: { label: '해지', cls: 'text-ink-soft bg-paper-shade border border-rule' },
}
/** 상태 값이 네 가지 중 하나인지 */
export const isOrgStatus = (s: unknown): boolean => ORG_STATUS_OPTIONS.some((o) => o.value === s)

/**
 * @함수명: rowToInput
 * @설명: 저장된 한 줄을 화면 입력 18칸(문자열)으로 바꿉니다.
 *        「추가분 남은 개월」은 저장된 값이 아니라 지금 남은 개월을 넣습니다 — 저장 값은
 *        기준 달 시점의 숫자라, 그대로 다시 저장하면 지나간 달만큼 늘어나 버립니다.
 * @매개변수: row - 표의 한 줄 / monthsLeftNow - 서버 함수(gw_org_extra_months_left)가 계산한 지금 남은 개월
 */
export function rowToInput(row: OrgRow, monthsLeftNow: number): OrgLicenseInput {
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  return {
    license_key: row.license_key, org_name: s(row.org_name), biz_reg_no: s(row.biz_reg_no),
    contact_name: s(row.contact_name), contact_phone: s(row.contact_phone), contact_email: s(row.contact_email),
    contract_doc_no: s(row.contract_doc_no), pc_count: s(row.pc_count),
    contract_start: s(row.contract_start), contract_end: s(row.contract_end),
    base_package_krw: s(row.base_package_krw), extra_package_krw: s(row.extra_package_krw),
    extra_months_left: s(monthsLeftNow), credit_start_month: s(row.credit_start_month),
    ai_workspace_id: s(row.ai_workspace_id), workspace_limit_usd: s(row.workspace_limit_usd),
    fx_krw_per_usd: s(row.fx_krw_per_usd), issuer_note: s(row.issuer_note),
  }
}

/**
 * @함수명: inputToColumns
 * @설명: 화면 입력을 저장 값으로 바꿉니다 — 발급 SQL의 입력값 구획과 같은 규칙
 *        (선택 칸은 비우면 NULL, 숫자는 n(), 한도는 비우면 NULL).
 *        추가 패키지 두 칸(extra_*)은 충전 규칙이 따로 있어 여기에 넣지 않습니다.
 */
export function inputToColumns(input: OrgLicenseInput): Record<string, string | number | null> {
  const opt = (key: keyof OrgLicenseInput) => v(input, key) || null
  return {
    org_name: v(input, 'org_name'),
    biz_reg_no: opt('biz_reg_no'),
    contact_name: opt('contact_name'),
    contact_phone: opt('contact_phone'),
    contact_email: opt('contact_email'),
    contract_doc_no: opt('contract_doc_no'),
    pc_count: n(input, 'pc_count'),
    contract_start: v(input, 'contract_start'),
    contract_end: v(input, 'contract_end'),
    issuer_note: opt('issuer_note'),
    base_package_krw: n(input, 'base_package_krw'),
    credit_start_month: v(input, 'credit_start_month'),
    ai_workspace_id: opt('ai_workspace_id'),
    workspace_limit_usd: v(input, 'workspace_limit_usd') === '' ? null : n(input, 'workspace_limit_usd'),
    fx_krw_per_usd: n(input, 'fx_krw_per_usd'),
  }
}

/** 저장 값 두 개가 같은지 — 숫자 칸은 숫자로 비교(DB가 '1500'·1500 어느 쪽으로 주든 같게) */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return (a ?? null) === (b ?? null)
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b)
  return String(a) === String(b)
}

/** 정수여야 하는 칸 — 소수가 들어오면 DB가 형식 오류를 낸다(발급 기능과 같은 확인) */
export const INTEGER_FIELDS = ['pc_count', 'base_package_krw', 'extra_package_krw', 'extra_months_left'] as const

/** 정수 칸에 소수가 없는지 */
export function integersOk(input: OrgLicenseInput): boolean {
  return INTEGER_FIELDS.every((f) => { const x = n(input, f); return x === Math.floor(x) })
}
