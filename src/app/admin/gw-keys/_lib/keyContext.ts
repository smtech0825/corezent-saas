/**
 * @파일: admin/gw-keys/_lib/keyContext.ts
 * @설명: 라이선스 키 한 개가 "어디에 묶여 있는지"를 읽는다 — 기관 표에 있는 키인지,
 *        사이트 구매(본체 licenses)에 연결된 키인지, 카드 구독에 연결된 키인지.
 *        상세 화면과 수정 기능이 같은 판정을 쓰도록 한 곳에 둔다(두 곳에 적으면 어긋난다).
 *        ★ 구독 판정은 결제 웹훅이 키를 찾아가는 길과 같다:
 *          본체 licenses(serial_key) → order_id → subscriptions. 구독 행이 있으면 결제사가
 *          갱신할 때마다 만료일을 덮어쓰므로, 그런 키의 만료일·PC 수는 화면에서 잠근다.
 *        서버 전용.
 */

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { GwClient } from './gwDb'

export interface KeyContext {
  /** 기관 표(gw_org_licenses)에 행이 있는 키면 기관명, 아니면 null */
  orgName: string | null
  /** 사이트 구매로 만들어진 키면 본체 licenses 행 정보, 아니면 null */
  site: { licenseId: string; status: string; orderId: string | null; expiresAt: string | null } | null
  /** 카드 구독에 연결된 키인지 — true면 만료일·PC 수는 결제사가 정한다 */
  hasSubscription: boolean
  /** 구독의 현재 결제 기간 끝(결제사가 알려 준 값) — 중지했던 구독 키를 다시 켤 때 만료일을 맞추는 데 쓴다 */
  subPeriodEnd: string | null
}

/** 만료일·PC 수를 이 화면에서 못 바꾸는 사유 — 'org'=기관 화면에서, 'sub'=결제사가 관리 */
export type TermsLock = 'org' | 'sub' | null

/**
 * @함수명: termsLockOf
 * @설명: 만료일·PC 수 잠금 판정 — 기관 키가 먼저(기관 화면이 두 표를 함께 맞춘다).
 *        결제사 주문 번호가 있는데 사이트 쪽 줄을 못 찾은 키도 잠근다 — 구독 키일 수 있는데
 *        확인할 길이 없어서다(키 교체 뒤 동기화가 실패한 경우).
 * @매개변수: ctx - 연결 상태 / lsOrderId - license_keys.ls_order_id
 */
export function termsLockOf(ctx: KeyContext, lsOrderId: string | null): TermsLock {
  if (ctx.orgName !== null) return 'org'
  if (ctx.hasSubscription) return 'sub'
  return !ctx.site && lsOrderId ? 'sub' : null
}

/**
 * @함수명: loadKeyContext
 * @설명: 키의 연결 상태를 읽습니다. 조회가 하나라도 실패하면 null을 돌려줍니다 —
 *        잠금 여부를 모르는 채로 수정하게 두면 구독 키의 값을 잘못 바꿀 수 있어서입니다.
 * @매개변수: gw - 앱 DB 접속 / licenseKey - 확인할 키
 * @반환값: 연결 상태, 조회 실패 시 null
 */
export async function loadKeyContext(gw: GwClient, licenseKey: string): Promise<KeyContext | null> {
  const site = createAdminClient()
  const [org, lic] = await Promise.all([
    gw.from('gw_org_licenses').select('org_name').eq('license_key', licenseKey).maybeSingle(),
    site.from('licenses').select('id, status, order_id, expires_at').eq('serial_key', licenseKey).maybeSingle(),
  ])
  if (org.error || lic.error) {
    console.error('[gw-admin] 키 연결 상태 조회 실패:', org.error?.message ?? lic.error?.message)
    return null
  }

  let hasSubscription = false
  let subPeriodEnd: string | null = null
  const orderId = (lic.data?.order_id as string | null) ?? null
  if (orderId) {
    const { data: subs, error: subErr } = await site.from('subscriptions').select('id, current_period_end').eq('order_id', orderId)
      .order('current_period_end', { ascending: false, nullsFirst: false }).limit(1)
    if (subErr) {
      console.error('[gw-admin] 구독 연결 조회 실패:', subErr.message)
      return null
    }
    hasSubscription = (subs ?? []).length > 0
    subPeriodEnd = (subs?.[0]?.current_period_end as string | null | undefined) ?? null
  }

  return {
    orgName: org.data ? String(org.data.org_name ?? '') : null,
    site: lic.data
      ? {
          licenseId: lic.data.id as string,
          status: String(lic.data.status ?? ''),
          orderId,
          expiresAt: (lic.data.expires_at as string | null) ?? null,
        }
      : null,
    hasSubscription,
    subPeriodEnd,
  }
}
