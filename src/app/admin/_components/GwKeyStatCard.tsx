/**
 * @컴포넌트: GwKeyStatCard
 * @설명: 관리자 개요의 「사용 중인 지니워크 키」 카드(서버 컴포넌트).
 *        지니워크 라이선스 전용 DB(GW_SUPABASE)의 license_keys에서 지금 쓸 수 있는 키를 센다
 *        — 중지·만료·시험 키(GW-TEST-)는 뺀다. 개인/기관은 기관 표(gw_org_licenses)에 행이 있는지로 가른다.
 *        본체 licenses(사이트 구매 기록)는 같은 키가 두 DB에 있어 더하지 않고 아래 줄에 따로 적는다.
 *        ★ 외부 DB라 느리거나 실패할 수 있다 — 개요 화면은 이 카드를 Suspense로 감싸 다른 카드가 먼저 뜨고,
 *          2.5초 안에 답이 없거나 실패하면 이 카드만 「응답 없음」으로 그린다(0으로 그리지 않는다).
 */

import { Key } from 'lucide-react'
import StatCard from '@/components/common/StatCard'
import { gwClient } from '@/app/admin/gw-keys/_lib/gwDb'

const TIMEOUT_MS = 2500
/** 시험용 키 접두사 — 개인 라이선스 화면의 시험 키 기준과 같다(test- 는 실제 무료 체험 키라 센다) */
const TEST_KEY_PREFIX = 'GW-TEST-'
const LABEL = '사용 중인 지니워크 키'

interface Props {
  /** 본체 licenses의 활성 행 수(사이트 구매 기록) */
  siteLicenses: number
}

/** 천 단위 쉼표 */
function fmt(n: number): string {
  return new Intl.NumberFormat('ko-KR').format(n)
}

/**
 * @함수명: countGwKeys
 * @설명: 지금 쓸 수 있는 지니워크 키를 개인/기관으로 나눠 셉니다.
 * @반환값: { personal, org } 또는 실패 시 null
 */
async function countGwKeys(): Promise<{ personal: number; org: number } | null> {
  const gw = gwClient()
  if (!gw) return null
  const nowIso = new Date().toISOString()
  // ponytail: 행을 받아 세는 방식 — 키가 수천 개가 되면 count 쿼리 두 번으로 바꾼다(지금 수십 개)
  const { data, error } = await gw
    .from('license_keys')
    .select('license_key, gw_org_licenses(license_key)')
    .eq('is_active', true)
    .or(`expires_at.is.null,expires_at.gte."${nowIso}"`)
    .not('license_key', 'like', `${TEST_KEY_PREFIX}%`)
  if (error) {
    console.error('[admin overview] 지니워크 키 수 조회 실패:', error.message)
    return null
  }
  let org = 0
  for (const row of (data ?? []) as Array<{ gw_org_licenses: unknown }>) {
    const o = row.gw_org_licenses
    if (Array.isArray(o) ? o.length > 0 : o != null) org += 1
  }
  return { personal: (data?.length ?? 0) - org, org }
}

/** 개요 카드 — 조회가 끝나면 그린다(감싼 Suspense가 그동안 GwKeyStatCardFallback을 보여 준다) */
export default async function GwKeyStatCard({ siteLicenses }: Props) {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))
  const counts = await Promise.race([countGwKeys().catch(() => null), timeout])
  const siteRow = { label: '사이트 구매 기록', value: fmt(siteLicenses) }

  if (!counts) {
    return (
      <StatCard
        icon={<Key size={17} className="text-mark" />}
        value="응답 없음"
        label={LABEL}
        subline="지니워크 라이선스 DB가 답하지 않았습니다. 새로 고쳐 보세요."
        subMetrics={[siteRow]}
      />
    )
  }
  return (
    <StatCard
      icon={<Key size={17} className="text-mark" />}
      value={fmt(counts.personal + counts.org)}
      label={LABEL}
      subline="중지·만료·시험 키 제외"
      subMetrics={[
        { label: '개인', value: fmt(counts.personal) },
        { label: '기관', value: fmt(counts.org) },
        siteRow,
      ]}
    />
  )
}

/** 조회 중에 보여 줄 같은 크기의 자리 카드 */
export function GwKeyStatCardFallback({ siteLicenses }: Props) {
  return (
    <StatCard
      icon={<Key size={17} className="text-mark" />}
      value="…"
      label={LABEL}
      subMetrics={[{ label: '사이트 구매 기록', value: fmt(siteLicenses) }]}
    />
  )
}
