/**
 * @파일: admin/gw-keys/_lib/gwDb.ts
 * @설명: 지니워크 라이선스 관리 화면(개인·기관)의 서버 공용 도우미 — 앱 DB 접속과 작업 기록.
 *        ★ 여기서 말하는 앱 DB = 지니워크 라이선스 전용 Supabase(GW_SUPABASE_*)다.
 *          지니스톡(LICENSE_SUPABASE_*)과 사이트 본체 DB가 아니다 — 접속은 이 함수로만 얻는다.
 *        서버 전용 — 서비스 키를 읽으므로 클라이언트 컴포넌트에서 import 금지
 *        ('server-only' 표시가 있어, 브라우저 쪽 파일이 이 파일을 끌어오면 빌드가 실패한다).
 */

import 'server-only'
import { licenseClientFor } from '@/app/api/license/_lib_supabase'
import { logAdminActivity, currentUserIdForLog } from '@/lib/adminActivityLog'

export type GwClient = ReturnType<typeof licenseClientFor>

/** 앱 DB 접속 정보가 없을 때 화면에 보여 줄 문장 */
export const GW_ENV_MISSING = '앱 DB 접속 정보가 없습니다. 운영 환경 설정(GW_SUPABASE_*)을 확인해 주세요.'

/** 개인 라이선스 표(license_keys)의 칸 전부 — 표에 있는 순서 그대로(2026-12-08 실측) */
export const KEY_COLUMNS = 'id, license_key, tier, product, source, buyer_email, expires_at, is_active, issued_at, ls_order_id, plan'

/** license_keys 한 줄 */
export interface KeyRow {
  id: number
  license_key: string
  tier: string | null
  product: string
  source: string | null
  buyer_email: string | null
  expires_at: string | null
  is_active: boolean
  issued_at: string
  ls_order_id: string | null
  plan: string | null
}

/**
 * @함수명: gwClient
 * @설명: 앱 DB 접속을 돌려줍니다. 접속 정보가 없으면 예외 대신 null — 화면이 안내문을 보여 줍니다.
 */
export function gwClient(): GwClient | null {
  try {
    return licenseClientFor('geniework')
  } catch (err) {
    console.error('[gw-admin] 앱 DB 접속 실패:', err instanceof Error ? err.message : String(err))
    return null
  }
}

/**
 * @함수명: logLicenseAction
 * @설명: 라이선스 추가·수정 작업을 작업 기록에 남깁니다. 기록 실패가 본 작업을 막지 않습니다.
 *        ★ 키 전체를 넘기지 말 것 — targetId·detail에는 앞 8자만 가린 값(maskSecret)을 넣는다.
 * @매개변수: action - 동작 코드(license.* · org_license.*) / targetId - 대상 표시 / detail - 전·후 값
 */
export async function logLicenseAction(action: string, targetId: string, detail: Record<string, unknown>): Promise<void> {
  try {
    const actor = await currentUserIdForLog()
    if (actor) await logAdminActivity({ adminUserId: actor, action, targetType: 'license', targetId, detail })
  } catch { /* 기록 실패는 본 작업을 막지 않는다 */ }
}

/**
 * @함수명: parseRowId
 * @설명: 주소에 실려 온 행 번호(license_keys.id)를 확인합니다. 주소에는 키 대신 번호만 싣습니다
 *        — 키 전체가 주소에 들어가면 서버 요청 기록에 남기 때문입니다.
 * @반환값: 양의 정수, 아니면 null
 */
export function parseRowId(raw: unknown): number | null {
  const s = String(raw ?? '')
  if (!/^[1-9]\d{0,14}$/.test(s)) return null
  return Number(s)
}
