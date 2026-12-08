'use server'

/**
 * @파일: admin/gw-keys/search-actions.ts
 * @설명: 개인·기관 라이선스 목록의 검색 — 검색어를 주소가 아니라 요청 본문으로 받는다.
 *        ★ 키 전체를 넣어 찾으면 그 키의 상세 화면으로 바로 보낸다(주소에는 행 번호만 실린다).
 *          키 전체가 주소에 실리면 브라우저 방문 기록과 서버 요청 기록에 남기 때문이다.
 *          키가 아닌 검색어(메일·기관명·키 일부)는 예전처럼 목록 주소의 q로 넘긴다.
 */

import { redirect } from 'next/navigation'
import { guardAdmin } from '@/app/admin/_lib/adminActionResult'
import { gwClient } from './_lib/gwDb'

const KEYS_PATH = '/admin/gw-keys'
const ORGS_PATH = '/admin/gw-orgs'

/** 폼 값 한 칸을 짧은 문자열로 */
const field = (form: FormData, name: string) => String(form.get(name) ?? '').trim().slice(0, 80)

/**
 * @함수명: findExactKey
 * @설명: 검색어가 실제 키와 같으면(대소문자는 가리지 않음) 그 줄의 번호와 기관 키 여부를 돌려줍니다.
 *        찾지 못했거나, 두 줄 이상 걸리거나, 조회에 실패하면 null — 그때는 목록 검색으로 넘어갑니다.
 */
async function findExactKey(q: string): Promise<{ id: number; isOrg: boolean } | null> {
  const gw = q ? gwClient() : null
  if (!gw) return null
  // ilike에 와일드카드 없이 넣으면 "대소문자만 무시한 완전 일치"다 — 검색어 안의 % _ \ 는 글자 그대로 찾게 이스케이프한다
  const exact = q.replace(/[\\%_]/g, (m) => `\\${m}`)
  const { data, error } = await gw.from('license_keys').select('id, gw_org_licenses(license_key)').ilike('license_key', exact).limit(2)
  const rows = (data ?? []) as unknown as { id: number; gw_org_licenses: unknown }[]
  if (error || rows.length !== 1) return null
  const org = rows[0].gw_org_licenses
  return { id: Number(rows[0].id), isOrg: Array.isArray(org) ? org.length > 0 : org !== null }
}

/** 목록 주소 만들기 — 빈 값은 싣지 않는다 */
function listUrl(path: string, params: Record<string, string>): string {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '')).toString()
  return qs ? `${path}?${qs}` : path
}

/**
 * @함수명: searchKeys
 * @설명: 개인 라이선스 목록 검색. 키 전체와 같으면 그 키의 상세 화면으로, 아니면 목록 검색으로 보냅니다.
 */
export async function searchKeys(form: FormData): Promise<void> {
  if (await guardAdmin()) redirect(KEYS_PATH)
  const q = field(form, 'q')
  const hit = await findExactKey(q)
  if (hit) redirect(`${KEYS_PATH}/${hit.id}`)
  redirect(listUrl(KEYS_PATH, { kind: field(form, 'kind'), state: field(form, 'state'), q }))
}

/**
 * @함수명: searchOrgs
 * @설명: 기관 라이선스 목록 검색. 키 전체와 같으면 그 키의 상세 화면(기관 키면 기관 화면)으로,
 *        아니면 목록 검색으로 보냅니다.
 */
export async function searchOrgs(form: FormData): Promise<void> {
  if (await guardAdmin()) redirect(ORGS_PATH)
  const q = field(form, 'q')
  const hit = await findExactKey(q)
  if (hit) redirect(`${hit.isOrg ? ORGS_PATH : KEYS_PATH}/${hit.id}`)
  redirect(listUrl(ORGS_PATH, { status: field(form, 'status'), q }))
}
