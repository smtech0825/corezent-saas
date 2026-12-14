/**
 * @파일: dashboard/licenses/_lib/pc-status.ts
 * @설명: 내 라이선스의 「PC 변경」 한 줄에 쓰는 지니워크 키 상태(2026-12-14 수정계획 4-3).
 *        지니워크 라이선스 전용 DB(GW_SUPABASE_*)에서 읽기만 한다 — 해제는 actions.ts가 기존 함수로 한다.
 *        ★ 규칙값은 DB 설정(license_program_config) 단일 출처 — 평생 배수·30일 횟수를 코드에 적지 않는다.
 *        남은 횟수 = 평생 상한(PC 수 × 배수) − 지금까지 인증한 서로 다른 PC 수(처음 설치한 PC 수보다 적으면 그 수).
 *        ★ 서로 다른 PC 수는 등록 기록(license_event_log)과 지금 등록(hwid_mapping)을 합쳐 센다 —
 *          기록이 생기기 전에 등록된 PC가 있어 DB 함수보다 조금 보수적이다(되는 것을 안 된다고 하지는 않음).
 *        서버 전용 — 서비스 키를 쓰므로 클라이언트에서 import 금지.
 */

import 'server-only'
import { licenseClientFor } from '@/app/api/license/_lib_supabase'
import { tierPcCount } from '@/app/admin/gw-keys/_lib/keyRules'

/** 키 하나의 PC 상태(화면으로 그대로 넘기는 값 — 키 원문은 담지 않는다) */
export interface PcStatus {
  /** 지금 인증된 PC 수 */
  pcs: number
  /** 이 키로 동시에 쓸 수 있는 PC 수(1PC용 = 1) */
  limit: number
  /** 가장 최근에 인증된 시각 */
  lastAt: string | null
  /** 새 PC로 옮길 수 있는 남은 횟수 */
  left: number
  /** 기간 제한에 걸렸으면 다시 할 수 있는 시각 */
  nextAt: string | null
  /** 기간 제한 규칙(예: 30일에 2번) */
  periodDays: number
  periodMax: number
  /** 앱 DB에서 사용 중인 키인지(멈춤·만료면 false) */
  usable: boolean
}

type EventRow = { license_key: string; event_type: string; hwid: string | null; created_at: string }

/**
 * @함수명: loadPcStatus
 * @설명: 지니워크 키 여러 개의 PC 상태를 한 번에 읽습니다. 하나라도 읽기에 실패하면 빈 결과를 돌려줘
 *        화면은 PC 줄만 숨기고 나머지는 그대로 보이게 합니다.
 * @매개변수: keys - 회원 본인의 지니워크 키(서버가 회원 구매 기록에서 꺼낸 것)
 * @반환값: 키 → 상태
 */
export async function loadPcStatus(keys: string[]): Promise<Map<string, PcStatus>> {
  const out = new Map<string, PcStatus>()
  if (keys.length === 0) return out
  try {
    const gw = licenseClientFor('geniework')
    const [rows, maps, events, cfg] = await Promise.all([
      gw.from('license_keys').select('license_key, tier, is_active, expires_at').in('license_key', keys),
      gw.from('hwid_mapping').select('license_key, hwid, created_at').in('license_key', keys),
      gw.from('license_event_log').select('license_key, event_type, hwid, created_at')
        .in('license_key', keys).in('event_type', ['register', 'reset']),
      gw.from('license_program_config')
        .select('lifetime_pc_multiplier, reset_period_days, reset_max_per_period').maybeSingle(),
    ])
    const err = rows.error ?? maps.error ?? events.error ?? cfg.error
    if (err || !cfg.data) {
      console.error('[pc-status] 읽기 실패(PC 줄 숨김):', err?.message ?? '설정 없음')
      return out
    }
    const multiplier = Number(cfg.data.lifetime_pc_multiplier)
    const periodDays = Number(cfg.data.reset_period_days)
    const periodMax = Number(cfg.data.reset_max_per_period)
    const now = Date.now()
    const windowStart = now - periodDays * 86_400_000

    for (const r of rows.data ?? []) {
      const key = r.license_key as string
      const limit = tierPcCount(r.tier as string | null)
      if (limit === null) continue // PC 수가 비어 있는 키(결제 대기 등)는 줄을 그리지 않는다

      const mine = (maps.data ?? []).filter((m) => m.license_key === key)
      const ev = ((events.data ?? []) as EventRow[]).filter((e) => e.license_key === key)
      const seen = new Set<string>([
        ...ev.filter((e) => e.event_type === 'register' && e.hwid).map((e) => e.hwid as string),
        ...mine.map((m) => m.hwid as string),
      ])
      const cap = Math.floor(limit * multiplier)
      const left = Math.max(0, cap - Math.max(seen.size, limit))

      // 기간 제한 — DB 함수(reset_geniework_hwids)와 같은 계산: 기간 안 횟수가 한도면 (횟수−한도)번째 기록 + 기간
      const resets = ev.filter((e) => e.event_type === 'reset' && new Date(e.created_at).getTime() > windowStart)
        .map((e) => new Date(e.created_at).getTime()).sort((a, b) => a - b)
      const nextAt = resets.length >= periodMax
        ? new Date(resets[resets.length - periodMax] + periodDays * 86_400_000).toISOString()
        : null

      const lastAt = mine.map((m) => m.created_at as string).sort().at(-1) ?? null
      const expired = r.expires_at !== null && new Date(r.expires_at as string).getTime() < now
      out.set(key, {
        pcs: mine.length, limit, lastAt, left, nextAt, periodDays, periodMax,
        usable: Boolean(r.is_active) && !expired,
      })
    }
  } catch (e) {
    console.error('[pc-status] 읽기 실패(PC 줄 숨김):', e instanceof Error ? e.message : String(e))
  }
  return out
}
