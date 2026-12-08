'use server'

/**
 * @파일: admin/gw-orgs/actions.ts
 * @설명: 기관 라이선스(앱 DB gw_org_licenses) 추가·수정 서버 기능 — 여러 기관 한 번에 발급, 한 줄 수정.
 *        ★ 쓰는 곳은 지니워크 라이선스 전용 DB뿐이다(본체 DB에는 작업 기록 한 줄만).
 *        ★ 계산·검증·값 해석은 기관 발급 정본(org-license/_lib/orgLicenseSql.ts)을 그대로 쓴다.
 *          발급은 기존 DB 함수 issue_org_license(두 표 한 묶음)를 기관마다 한 번씩 부른다.
 *        ★ 수정 규칙 — 정본 SQL과 같은 뜻:
 *          · 추가 패키지 총액·남은 개월을 바꾸면 "충전"이다 → 기준 달을 이번 달(한국)로 바꾼다.
 *          · 저장하면 키(license_keys)의 PC 수·만료를 계약 값에 맞춘다
 *            (tier = PC 수 + 'pc', 만료 = 종료일 밤 23:59:59 한국 시간 — keyRules.kstEndOfDayIso, 메일 = 담당자 메일).
 */

import { guardAdmin, dbFailure, type AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { newGenieWorkKey } from '@/lib/bank-transfer-license'
import { maskSecret, maskSecretsInText } from '@/lib/mask'
import { type OrgLicenseInput, validateInput, v, n } from '@/app/admin/org-license/_lib/orgLicenseSql'
import { toRpcArgs } from '@/app/admin/org-license/_lib/orgLicenseRpc'
import { gwClient, logLicenseAction, parseRowId, GW_ENV_MISSING } from '@/app/admin/gw-keys/_lib/gwDb'
import { kstEndOfDayIso, kstMonth } from '@/app/admin/gw-keys/_lib/keyRules'
import { type OrgRow, inputToColumns, sameValue, integersOk, isOrgStatus } from './_lib/orgRow'

/** 추가 패키지 두 칸 — 이 값을 바꾸는 것이 충전이다 */
const EXTRA_FIELDS = ['extra_package_krw', 'extra_months_left'] as const

/** 한 번에 발급할 수 있는 기관 수 */
const MAX_BULK = 100

/** 실패 결과 한 줄 만들기 */
const fail = (reason: string) => ({ status: 'failed' as const, reason })

/** 기관 키 한 개 — 개인 키와 같은 암호학적 난수에 ORG 표시만 붙인다(GW-ORG-XXXX-XXXX-XXXX) */
const newOrgKey = () => newGenieWorkKey().replace(/^GW-/, 'GW-ORG-')

/** 입력 검증 — 정본 규칙 + 정수 확인. 통과하면 null, 아니면 화면에 보여 줄 사유 */
function checkInput(input: OrgLicenseInput, skip: readonly string[] = []): string | null {
  const errs = validateInput(input).filter((m) => m.kind === 'err' && !skip.includes(m.field))
  if (errs.length > 0) return `입력에 오류가 ${errs.length}곳 있습니다. 화면의 붉은 표시를 먼저 고쳐 주세요.`
  if (!integersOk(input)) return '금액·개월·PC 수는 정수만 넣을 수 있습니다(소수 불가).'
  return null
}

// ─── 여러 기관 한 번에 발급 ──────────────────────────────────────────────────

export interface BulkOrgResult {
  /** 발급된 기관과 키 */ issued: { orgName: string; key: string }[]
  /** 발급에 실패해 멈춘 기관 이름(없으면 null) */ stoppedAt: string | null
  /** 발급됐는지 확인하지 못해 멈춘 기관 이름(없으면 null) — 다시 넣기 전에 목록에서 확인해야 한다 */ unsure: string | null
  /** 아직 발급하지 않은 기관 이름(stoppedAt은 포함, unsure는 제외) */ remaining: string[]
}

/**
 * @함수명: bulkIssueOrgs
 * @설명: 같은 계약 조건으로 기관 1~100곳에 라이선스를 발급합니다. 기관마다 키를 새로 만들고
 *        발급 함수를 한 번씩 부릅니다(기관 하나는 두 표가 한 묶음). 중간에 실패하면 거기서 멈추고
 *        어디까지 됐는지 돌려줍니다 — 같은 오류로 나머지가 줄줄이 실패하지 않게.
 * @매개변수: common - 계약·크레딧 조건(license_key·org_name 칸은 쓰지 않음) / orgNames - 기관명 목록
 */
export async function bulkIssueOrgs(common: OrgLicenseInput, orgNames: string[]): Promise<AdminActionResult<BulkOrgResult>> {
  const denied = await guardAdmin()
  if (denied) return denied

  const names = (Array.isArray(orgNames) ? orgNames : []).map((s) => String(s ?? '').trim()).filter(Boolean)
  if (names.length < 1 || names.length > MAX_BULK) return fail(`기관명을 1~${MAX_BULK}줄 넣어 주세요.`)
  if (names.some((s) => s.length > 100)) return fail('기관명은 100자까지 넣을 수 있습니다.')
  if (new Set(names).size !== names.length) return fail('같은 기관명이 두 번 들어 있습니다. 겹치는 줄을 지워 주세요.')

  // 기관마다 다른 값은 여기서 받지 않는다 — 같은 사업자번호·담당자·AI 워크스페이스가 여러 기관에 들어가지 않게
  const base: OrgLicenseInput = {
    ...common, biz_reg_no: '', contract_doc_no: '', contact_name: '', contact_phone: '', contact_email: '',
    ai_workspace_id: '', workspace_limit_usd: '',
  }
  const bad = checkInput({ ...base, license_key: newOrgKey(), org_name: names[0] })
  if (bad) return fail(bad)

  const gw = gwClient()
  if (!gw) return fail(GW_ENV_MISSING)

  // 같은 이름이 이미 있으면 막는다 — 응답이 끊겨 [발급]을 다시 눌렀을 때 같은 기관에 키가 두 개 생기지 않게
  // ponytail: 기관명을 전부 읽어 서버에서 비교한다(이름을 주소에 실으면 100곳에서 주소가 너무 길어진다).
  // 한 번에 1,000줄까지 읽으니, 기관이 1,000곳을 넘으면 나눠 읽도록 바꿀 것.
  const { data: dup, error: dupErr } = await gw.from('gw_org_licenses').select('org_name').range(0, 999)
  if (dupErr) return dbFailure('기관명 중복 확인', dupErr)
  const existing = new Set((dup ?? []).map((d) => String(d.org_name).trim()))
  const taken = names.filter((s) => existing.has(s))
  if (taken.length > 0) {
    return fail(`이미 같은 이름의 기관 라이선스가 있습니다: ${taken.slice(0, 5).join(', ')}${taken.length > 5 ? ` 외 ${taken.length - 5}곳` : ''}. 이 줄을 지우고 다시 눌러 주세요. 같은 기관에 하나 더 발급하려면 「기관 1곳 발급」 화면을 쓰세요.`)
  }

  const issued: { orgName: string; key: string }[] = []
  let stoppedAt: string | null = null
  let unsure: string | null = null
  names: for (const orgName of names) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const key = newOrgKey()
      const { error } = await gw.rpc('issue_org_license', toRpcArgs({ ...base, license_key: key, org_name: orgName }))
      if (!error) { issued.push({ orgName, key }); continue names }
      if ((error as { code?: string }).code === '23505' && attempt === 0) continue // 키가 겹침(사실상 없음) — 새 키로 한 번 더
      console.error('[gw-orgs] 발급 실패:', maskSecretsInText(String(error.message)))
      // 응답만 끊겼고 실제로는 등록됐을 수 있다 — 다시 읽어 있으면 성공, 읽지도 못하면 "확인 못 함"
      const { data: after, error: afterErr } = await gw.from('gw_org_licenses').select('license_key').eq('license_key', key).maybeSingle()
      if (after) { issued.push({ orgName, key }); continue names }
      if (afterErr) unsure = orgName
      else stoppedAt = orgName
      break names
    }
  }

  if (issued.length > 0) {
    await logLicenseAction('org_license.bulk_issue', `${issued.length}건`, {
      count: issued.length, requested: names.length, stopped_at: stoppedAt, unsure,
      pc_count: common.pc_count.trim(), contract: `${common.contract_start.trim()} ~ ${common.contract_end.trim()}`,
      base_package_krw: common.base_package_krw.trim(), extra_package_krw: common.extra_package_krw.trim(),
      orgs: issued.slice(0, 30).map((i) => `${i.orgName} · ${maskSecret(i.key, 8)}`),
    })
  }
  if (issued.length === 0 && unsure) {
    return fail(`「${unsure}」가 발급됐는지 확인하지 못했습니다. 다시 누르기 전에 기관 라이선스 목록에서 먼저 확인해 주세요.`)
  }
  if (issued.length === 0) return fail(`「${stoppedAt}」 발급에 실패했습니다. 아무것도 만들어지지 않았습니다. 입력값을 확인하고 잠시 후 다시 시도해 주세요.`)

  // 앞에서부터 차례로 하다 멈추므로, 멈춘 자리 = 발급된 개수
  const remaining = stoppedAt ? names.slice(issued.length) : unsure ? names.slice(issued.length + 1) : []
  return { status: 'ok', created: { issued, stoppedAt, unsure, remaining } }
}

// ─── 한 줄 수정 ──────────────────────────────────────────────────────────────

export interface OrgUpdateResult {
  /** 기관 표에서 바뀐 칸 */ changed: string[]
  /** 키(license_keys)에서 함께 맞춘 칸 */ keySynced: string[]
  /** 추가 패키지 충전으로 처리했는지 */ topup: boolean
}

/**
 * @함수명: updateOrg
 * @설명: 기관 라이선스 한 줄을 수정합니다. 바뀐 칸만 쓰고, 키의 PC 수·만료를 계약 값에 맞춥니다.
 *        두 표를 한 묶음으로 쓸 수는 없어 기관 표 → 키 순서로 씁니다. 같은 값으로 다시 저장해도
 *        결과가 같으므로, 키 맞추기가 실패하면 다시 저장하면 됩니다(화면에 그렇게 안내한다).
 * @매개변수: id - 키의 행 번호(license_keys.id) / input - 화면 입력 18칸 / status - 상태 /
 *           touched - 화면에서 추가 패키지 총액(pkg)·남은 개월(months)을 손댔는지.
 *                     손대지 않은 칸은 화면 값을 쓰지 않는다(화면을 열어 둔 사이 달이 바뀌었을 수 있다)
 */
export async function updateOrg(
  id: number, input: OrgLicenseInput, status: string, touched: { pkg: boolean; months: boolean },
): Promise<AdminActionResult<OrgUpdateResult>> {
  const denied = await guardAdmin()
  if (denied) return denied
  const rowId = parseRowId(id)
  if (!rowId) return fail('대상을 찾지 못했습니다.')
  const gw = gwClient()
  if (!gw) return fail(GW_ENV_MISSING)

  const { data: keyRow, error: keyErr } = await gw
    .from('license_keys').select('id, license_key, tier, expires_at, buyer_email').eq('id', rowId).maybeSingle()
  if (keyErr) return dbFailure('라이선스 조회', keyErr)
  if (!keyRow) return fail('라이선스를 찾지 못했습니다. 목록을 새로 고쳐 주세요.')
  const key = keyRow.license_key as string

  const { data: orgData, error: orgErr } = await gw.from('gw_org_licenses').select('*').eq('license_key', key).maybeSingle()
  if (orgErr) return dbFailure('기관 라이선스 조회', orgErr)
  if (!orgData) return fail('기관 라이선스가 아닙니다. 목록을 새로 고쳐 주세요.')
  const org = orgData as unknown as OrgRow

  // 키는 화면이 아니라 DB에서 읽은 값으로 고정한다(다른 기관의 줄을 고치는 일이 없게)
  const fixed: OrgLicenseInput = { ...input, license_key: key }
  if (!isOrgStatus(status)) return fail('상태 값이 올바르지 않습니다.')
  const wantExpiry = kstEndOfDayIso(v(fixed, 'contract_end'))
  if (!wantExpiry) return fail('계약 종료일을 날짜로 골라 주세요.')

  // 지금 남은 추가 개월 — 서버 계산 함수 그대로(앱이 보는 값). 이 값과 화면 값이 다르면 충전이다
  const { data: leftNow, error: leftErr } = await gw.rpc('gw_org_extra_months_left', {
    p_left: org.extra_months_left, p_base_month: org.extra_base_month,
  })
  if (leftErr || typeof leftNow !== 'number') {
    console.error('[gw-orgs] 남은 개월 계산 실패:', leftErr?.message ?? '값 없음')
    return fail('추가분 남은 개월을 확인하지 못해 저장하지 않았습니다. 잠시 후 다시 시도해 주세요.')
  }

  const changes: Record<string, unknown> = {}
  const log: Record<string, { from: unknown; to: unknown }> = {}
  const put = (col: string, from: unknown, to: unknown) => { changes[col] = to; log[col] = { from, to } }

  const orgValues = org as unknown as Record<string, unknown>
  for (const [col, to] of Object.entries(inputToColumns(fixed))) {
    if (!sameValue(orgValues[col], to)) put(col, orgValues[col] ?? null, to)
  }
  if (status !== org.status) put('status', org.status, status)

  // 손대지 않은 칸은 DB 값(남은 개월은 지금 기준)을 쓴다 — 화면의 낡은 숫자로 되돌려 쓰지 않는다
  const extraPkg = touched?.pkg === true ? n(fixed, 'extra_package_krw') : Number(org.extra_package_krw)
  const extraLeft = touched?.months === true ? n(fixed, 'extra_months_left') : leftNow
  const topup = extraPkg !== Number(org.extra_package_krw) || extraLeft !== leftNow
  // 충전이 아니면 그 두 칸은 검사하지 않는다 — 추가분이 이미 다 지나간 기관
  // (총액은 남아 있고 남은 개월은 0)의 다른 칸을 고치지 못하게 되는 일을 막는다
  const bad = checkInput(
    { ...fixed, extra_package_krw: String(extraPkg), extra_months_left: String(extraLeft) },
    topup ? [] : EXTRA_FIELDS,
  )
  if (bad) return fail(bad)
  if (topup) {
    if (extraPkg !== Number(org.extra_package_krw)) put('extra_package_krw', org.extra_package_krw, extraPkg)
    put('extra_months_left', leftNow, extraLeft)
    put('extra_base_month', org.extra_base_month, kstMonth())
  }

  // ① 기관 표 — 바뀐 칸이 있을 때만
  if (Object.keys(changes).length > 0) {
    const { data: done, error } = await gw
      .from('gw_org_licenses').update({ ...changes, updated_at: new Date().toISOString() }).eq('license_key', key).select('license_key')
    if (error || (done ?? []).length !== 1) {
      const code = (error as { code?: string } | null)?.code
      if (code === '23514') return fail('앱 DB 제약에 걸렸습니다. 금액(0 이상)·환율(0 초과)·월 형식(YYYY-MM)을 확인해 주세요.')
      console.error('[gw-orgs] 수정 실패:', error?.message ?? '바뀐 줄 없음')
      return fail('기관 표에 저장하지 못했거나 결과를 확인하지 못했습니다. 화면을 새로 고쳐 값을 확인하고, 그대로면 다시 저장해 주세요.')
    }
  }

  // ② 키 — 계약 값과 다르면 맞춘다(발급 함수와 같은 규칙). "이번에 바꿨는지"가 아니라 "두 값이 다른지"로
  //    판단하므로, 키 맞추기만 실패했던 경우도 다시 저장하면 맞춰진다
  const keyChanges: Record<string, unknown> = {}
  const wantTier = `${n(fixed, 'pc_count')}pc`
  if (keyRow.tier !== wantTier) keyChanges.tier = wantTier
  const haveExpiry = keyRow.expires_at ? new Date(keyRow.expires_at as string).getTime() : null
  if (haveExpiry !== new Date(wantExpiry).getTime()) keyChanges.expires_at = wantExpiry
  const wantEmail = v(fixed, 'contact_email') || null
  if ((keyRow.buyer_email ?? null) !== wantEmail) keyChanges.buyer_email = wantEmail

  let keyFailed = false
  if (Object.keys(keyChanges).length > 0) {
    const { data: done, error } = await gw.from('license_keys').update(keyChanges).eq('id', rowId).select('id')
    if (error || (done ?? []).length !== 1) {
      console.error('[gw-orgs] 키 맞추기 실패:', error?.message ?? '바뀐 줄 없음')
      keyFailed = true
    } else {
      for (const col of Object.keys(keyChanges)) {
        log[`license_keys.${col}`] = { from: (keyRow as Record<string, unknown>)[col] ?? null, to: keyChanges[col] }
      }
    }
  }

  await logLicenseAction('org_license.update', maskSecret(key, 8), {
    org_name: org.org_name, changes: log, topup, ...(keyFailed ? { key_sync_failed: true } : {}),
  })

  if (keyFailed) {
    return fail('기관 표는 저장됐지만 키의 PC 수·만료를 맞추지 못했습니다. 앱 인증에는 아직 예전 값이 쓰입니다 — 같은 값으로 한 번 더 저장해 주세요.')
  }
  return { status: 'ok', created: { changed: Object.keys(changes), keySynced: Object.keys(keyChanges), topup } }
}
