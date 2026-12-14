/**
 * POST /api/license/validate
 *
 * Request:  { key: string, hwid: string, product?: 'geniepost' | 'geniestock' | 'geniework' }
 * Response: { valid, tier?, expiresAt?, remainingDays?, error?, errorCode? }
 *
 * 분기:
 *   - product === 'geniestock' | 'geniework' → Supabase 기반 검증 (티어/PC대수별 다중 PC 지원)
 *   - 그 외 (없음 or 'geniepost') → 기존 Google Sheets 검증 (변경 없음)
 *
 * 응답 shape는 두 경로 모두 동일하므로 앱 코드 변경 불필요.
 */

import { NextRequest, NextResponse } from 'next/server'
import { findByKey, patchCell, isStopped, isExpired, calcRemainingDays } from '../_lib'
import {
  findLicenseByKey as supaFindLicenseByKey,
  getHwidsForKey as supaGetHwidsForKey,
  registerHwid as supaRegisterHwid,
  isExpired as supaIsExpired,
  calcRemainingDays as supaCalcRemainingDays,
} from '../_lib_supabase'
import { maskSecretsInText } from '@/lib/mask'
import { trialUsedOnThisPc } from '@/lib/trial-issue'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const key     = (body?.key     as string | undefined)?.trim()
    const hwid    = (body?.hwid    as string | undefined)?.trim()
    const product = (body?.product as string | undefined)?.trim().toLowerCase()

    if (!key || !hwid) {
      return NextResponse.json(
        { valid: false, error: '키 또는 HWID가 누락됐어요.' },
        { status: 400 },
      )
    }

    // ─── Supabase 경로 (GenieStock / GenieWork) ──────────────────────────
    if (product === 'geniestock' || product === 'geniework') {
      return await validateSupabase(key, hwid, product)
    }

    // ─── 기존 GeniePost 경로 (Google Sheets) — 절대 수정 금지 ────────────
    const row = await findByKey(key)

    if (!row) {
      return NextResponse.json(
        { valid: false, error: '등록되지 않은 라이선스 키예요.', errorCode: 'NOT_FOUND' },
        { status: 404 },
      )
    }

    if (isStopped(row.status)) {
      return NextResponse.json({
        valid: false,
        error: '사용이 중지된 라이선스 키예요. 고객센터에 문의해주세요.',
        errorCode: 'STOPPED',
      })
    }

    if (isExpired(row.status, row.expiresAt)) {
      return NextResponse.json({
        valid: false,
        error: '만료된 라이선스 키예요. 갱신 후 다시 시도해주세요.',
        errorCode: 'EXPIRED',
      })
    }

    // ── HWID 확인 ────────────────────────────────────────────────────────────
    if (!row.hwid) {
      // 첫 활성화 — HWID 바인딩 + 상태 active
      await Promise.all([
        patchCell(row.rowNum, 'C', hwid),
        patchCell(row.rowNum, 'F', 'active'),
      ])
    } else if (row.hwid !== hwid) {
      return NextResponse.json({
        valid: false,
        error: '다른 PC에서 이미 인증된 키예요. PC 초기화가 필요하면 설정에서 요청해주세요.',
        errorCode: 'HWID_MISMATCH',
      })
    }

    return NextResponse.json({
      valid: true,
      tier: row.tier,
      expiresAt:     row.expiresAt ? new Date(row.expiresAt).toISOString() : undefined,
      remainingDays: calcRemainingDays(row.expiresAt),
    })
  } catch (err) {
    console.error('[License/validate]', maskSecretsInText(String(err)))
    return NextResponse.json(
      { valid: false, error: '서버 오류가 발생했어요. 잠시 후 다시 시도해주세요.' },
      { status: 500 },
    )
  }
}

// ─── Supabase 검증 (GenieStock / GenieWork 공용) ───────────────────────────

async function validateSupabase(
  key: string,
  hwid: string,
  product: 'geniestock' | 'geniework',
) {
  // 1. 라이선스 조회 (product 필터)
  const license = await supaFindLicenseByKey(key, product)
  if (!license) {
    return NextResponse.json({
      valid: false,
      error: '등록되지 않은 라이선스 키예요.',
      errorCode: 'NOT_FOUND',
    }, { status: 404 })
  }

  // 2. 활성 여부
  if (!license.isActive) {
    return NextResponse.json({
      valid: false,
      error: '사용이 중지된 라이선스 키예요. 고객센터에 문의해주세요.',
      errorCode: 'STOPPED',
    })
  }

  // 3. 만료 여부
  if (supaIsExpired(license)) {
    return NextResponse.json({
      valid: false,
      error: '만료된 라이선스 키예요. 갱신 후 다시 시도해주세요.',
      errorCode: 'EXPIRED',
    })
  }

  // 4. HWID 검사 (이미 등록된 기기는 통과, 신규는 한도 내 등록)
  const hwids = await supaGetHwidsForKey(key, product)
  const alreadyRegistered = hwids.some((h) => h.hwid === hwid)

  if (!alreadyRegistered) {
    // 무료 체험 키는 PC 하나당 평생 한 번(2026-12-14 수정계획 2-4) — 다른 체험 키로 인증한 적 있는 PC면 거절.
    // 지니워크 체험 키(test로 시작)에만 적용한다. 구매 키·기관 키·지니스톡은 이 검사를 거치지 않는다.
    // 관리자가 직접 준 체험 키(source tester-admin)는 대표님 판단으로 준 것이라 막지 않는다.
    if (product === 'geniework' && key.startsWith('test') && license.source !== 'tester-admin'
      && await trialUsedOnThisPc(key, hwid)) {
      return NextResponse.json({
        valid: false,
        error: '이 PC에서는 이미 무료 체험을 사용했어요. 계속 쓰시려면 구매해 주세요.',
        errorCode: 'TRIAL_ALREADY_USED',
      })
    }

    const result = await supaRegisterHwid(key, hwid, product)
    if (!result.ok) {
      // 분당 호출 한도 초과 — 429로 명확히 구분(앱이 재시도 간격 조절 가능)
      if (result.reason === 'RATE_LIMITED') {
        // RPC가 계산한 '다음 슬롯까지 남은 초'. 없으면 윈도우 크기(60초)로 폴백.
        const retryAfter = result.retryAfter && result.retryAfter > 0 ? result.retryAfter : 60
        return NextResponse.json({
          valid: false,
          error: '요청이 너무 잦아요. 잠시 후 다시 시도해주세요.',
          errorCode: 'RATE_LIMITED',
          retryAfter,
        }, { status: 429, headers: { 'Retry-After': String(retryAfter) } })
      }
      // 동시 PC 한도 초과 — 기존 UX 유지
      if (result.reason === 'HWID_LIMIT_REACHED') {
        return NextResponse.json({
          valid: false,
          error: '다른 PC에서 이미 인증된 키예요. PC 변경이 필요하면 사용 PC 변경을 진행해주세요.',
          errorCode: 'HWID_MISMATCH',
        })
      }
      // 누적 PC 상한 초과 — 거쳐간 distinct PC가 한도 도달(확정 거부, reset로도 회복 불가)
      if (result.reason === 'LIFETIME_PC_LIMIT_REACHED') {
        return NextResponse.json({
          valid: false,
          error: '이 라이선스로 사용할 수 있는 PC 수를 모두 사용했어요. 고객센터에 문의해주세요.',
          errorCode: 'LIFETIME_PC_LIMIT_REACHED',
        })
      }
      // NO_CONFIG 등 예기치 못한 사유 — 조용히 통과 금지(fail-closed)
      console.error(`[License/validate] 등록 거부(예상 외 사유): ${result.reason}`)
      return NextResponse.json({
        valid: false,
        error: '서버 오류가 발생했어요. 잠시 후 다시 시도해주세요.',
        errorCode: 'SERVER_ERROR',
      }, { status: 500 })
    }
  }

  // 5. 성공
  return NextResponse.json({
    valid: true,
    tier: license.tier,
    expiresAt:     license.expiresAt ? new Date(license.expiresAt).toISOString() : undefined,
    remainingDays: supaCalcRemainingDays(license.expiresAt),
  })
}
