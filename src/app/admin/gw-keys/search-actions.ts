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
 * 키처럼 생긴 검색어 — 영문·숫자·하이픈 8~64자. 2026-12-09 기준 키 73개는 모두 영문·숫자·하이픈 12~36자다.
 * 메일(@)·기관명(한글·공백)·짧은 조각은 키일 수 없으니 서울 DB 조회(약 0.36초)를 건너뛴다.
 * 범위를 넉넉히 잡아 둔 것이라, 혹시 벗어나는 키가 생겨도 목록 검색으로는 그대로 찾힌다.
 */
const KEY_LIKE = /^[A-Za-z0-9-]{8,64}$/

/**
 * @함수명: findExactKey
 * @설명: 검색어가 실제 키와 같으면(대소문자는 가리지 않음) 그 줄의 번호와 기관 키 여부를 돌려줍니다.
 *        찾지 못했거나, 두 줄 이상 걸리거나, 조회에 실패하면 null — 그때는 목록 검색으로 넘어갑니다.
 */
async function findExactKey(q: string): Promise<{ id: number; isOrg: boolean } | null> {
  const gw = KEY_LIKE.test(q) ? gwClient() : null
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
  const q = field(form, 'q')
  // 권한 확인과 키 찾기를 함께 돌린다 — 찾은 결과는 권한이 확인된 뒤에만 쓴다
  const [denied, hit] = await Promise.all([guardAdmin(), findExactKey(q)])
  if (denied) redirect(KEYS_PATH)
  if (hit) redirect(`${KEYS_PATH}/${hit.id}`)
  redirect(listUrl(KEYS_PATH, { kind: field(form, 'kind'), state: field(form, 'state'), month: field(form, 'month'), test: field(form, 'test'), q }))
}

/**
 * @함수명: searchOrgs
 * @설명: 기관 라이선스 목록 검색. 키 전체와 같으면 그 키의 상세 화면(기관 키면 기관 화면)으로,
 *        아니면 목록 검색으로 보냅니다.
 */
export async function searchOrgs(form: FormData): Promise<void> {
  const q = field(form, 'q')
  // 권한 확인과 키 찾기를 함께 돌린다 — 찾은 결과는 권한이 확인된 뒤에만 쓴다
  const [denied, hit] = await Promise.all([guardAdmin(), findExactKey(q)])
  if (denied) redirect(ORGS_PATH)
  if (hit) redirect(`${hit.isOrg ? ORGS_PATH : KEYS_PATH}/${hit.id}`)
  redirect(listUrl(ORGS_PATH, { status: field(form, 'status'), test: field(form, 'test'), q }))
}
