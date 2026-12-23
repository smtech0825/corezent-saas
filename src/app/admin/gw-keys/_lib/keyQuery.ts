/**
 * @파일: admin/gw-keys/_lib/keyQuery.ts
 * @설명: 개인 라이선스(키 목록) 조회 조건 — 화면과 CSV 내보내기가 같은 조건을 쓰도록 한 곳에 둔다
 *        (2026-12-14 수정계획 5-11에서 page.tsx에서 옮겨 옴. 동작은 그대로).
 *        서버 전용 — 앱 DB 접속(GwClient)을 받아 조회만 만든다.
 */

import 'server-only'
import { maskEmail } from '@/lib/mask'
import type { GwClient } from './gwDb'
import { kstMonthRange, SOON_DAYS, TEST_KEY_PREFIX, PURCHASE_SOURCES, TRIAL_SOURCES } from './keyRules'

/** 직접 발급 = 구매·체험 출처가 아닌 것(출처가 비어 있는 줄 포함) — PostgREST or 조건 */
const MANUAL_OR = `source.is.null,source.not.in.(${[...PURCHASE_SOURCES, ...TRIAL_SOURCES].map((s) => `"${s}"`).join(',')})`
export const TEST_LIKE = `${TEST_KEY_PREFIX}%`

/** 구분·상태 필터에 올 수 있는 값(빈 값 = 전체) */
const KIND_VALUES = ['org', 'trial', 'purchase', 'manual']
const STATE_VALUES = ['active', 'soon', 'expired', 'stopped']

/** 목록 필터 값 — like는 DB에 넣을 이스케이프된 검색어 */
export interface ListFilter { kind: string; state: string; month: string; like: string }

/**
 * @함수명: toLike
 * @설명: 검색어를 PostgREST or 조건에 안전한 LIKE 값으로 바꿉니다.
 *        or() 구분자(콤마·괄호·따옴표·*)는 공백으로, LIKE 와일드카드(% _ \)는 글자 그대로 찾게 이스케이프한다.
 */
export function toLike(q: string): string {
  return q.replace(/[,()*"]/g, ' ').replace(/[\\%_]/g, (m) => `\\${m}`).trim()
}

/**
 * @함수명: maskTrialSearch
 * @설명: 작업 기록에 남길 검색어가 무료 체험 키의 이메일(또는 @ 앞부분)이면 가립니다. 아니면 그대로 둡니다.
 *        확인하지 못하면(접속·조회 실패) 가립니다. 대상 기준은 keyRules.isTrialMailKey와 같다.
 * @매개변수: gw - 앱 DB 접속(없으면 null) / q - 검색어
 */
export async function maskTrialSearch(gw: GwClient | null, q: string): Promise<string> {
  const like = toLike(q)
  if (!like) return q
  if (!gw) return maskEmail(q)
  // @ 없는 검색어는 @ 앞부분에 걸릴 때만 — 「korea.kr」 같은 주소 뒷부분은 사람을 가리키지 않는다
  const { count, error } = await gw.from('license_keys').select('id, gw_org_licenses(license_key)', { count: 'exact', head: true })
    .is('gw_org_licenses', null).eq('source', 'tester').like('license_key', 'test-%').is('ls_order_id', null)
    .ilike('buyer_email', q.includes('@') ? `%${like}%` : `%${like}%@%`)
  if (error) console.error('[gw-keys] 검색어 확인 실패(가려서 기록):', error.message)
  return error || count === null || count > 0 ? maskEmail(q) : q
}

/**
 * @함수명: parseKeyFilter
 * @설명: 주소나 요청으로 받은 값을 검사해 목록 조건으로 만듭니다. 모르는 값은 「전체」로 둡니다.
 *        q(입력 그대로)와 like(DB용)를 나눈다 — 나누지 않으면 쪽을 넘길 때마다 역슬래시가 겹쳐 쌓인다.
 */
export function parseKeyFilter(raw: { kind?: string; state?: string; month?: string; q?: string; test?: string }) {
  const kind = KIND_VALUES.includes(raw.kind ?? '') ? (raw.kind as string) : ''
  const state = STATE_VALUES.includes(raw.state ?? '') ? (raw.state as string) : ''
  const month = kstMonthRange(raw.month ?? '') ? (raw.month as string) : ''
  const q = (raw.q ?? '').trim().slice(0, 80)
  return { kind, state, month, q, like: toLike(q), showTest: raw.test === '1' }
}

/**
 * @함수명: filteredKeys
 * @설명: 구분·상태·발급 월·검색어 조건을 건 license_keys 조회를 만듭니다(목록·시험 키 수 세기·CSV 공용).
 *        구분 필터는 기관 표가 붙어 있어야 걸리므로 select에 gw_org_licenses가 꼭 들어가야 한다.
 */
export function filteredKeys(gw: GwClient, select: string, head: boolean, f: ListFilter) {
  let query = gw.from('license_keys').select(select, { count: 'exact', head })
  if (f.kind === 'org') query = query.not('gw_org_licenses', 'is', null)
  if (f.kind === 'trial') query = query.is('gw_org_licenses', null).in('source', [...TRIAL_SOURCES])
  if (f.kind === 'purchase') query = query.is('gw_org_licenses', null).in('source', [...PURCHASE_SOURCES])
  if (f.kind === 'manual') query = query.is('gw_org_licenses', null).or(MANUAL_OR)

  const now = new Date()
  const nowIso = now.toISOString()
  const soonIso = new Date(now.getTime() + SOON_DAYS * 86_400_000).toISOString()
  if (f.state === 'stopped') query = query.eq('is_active', false)
  if (f.state === 'expired') query = query.eq('is_active', true).lt('expires_at', nowIso)
  if (f.state === 'soon') query = query.eq('is_active', true).gte('expires_at', nowIso).lt('expires_at', soonIso)
  if (f.state === 'active') query = query.eq('is_active', true).or(`expires_at.is.null,expires_at.gte."${soonIso}"`)

  const range = kstMonthRange(f.month)
  if (range) query = query.gte('issued_at', range.from).lt('issued_at', range.to)
  if (f.like) query = query.or(`license_key.ilike.%${f.like}%,buyer_email.ilike.%${f.like}%`)
  return query
}
