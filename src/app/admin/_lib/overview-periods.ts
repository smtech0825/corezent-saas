/**
 * @파일: admin/_lib/overview-periods.ts
 * @설명: 관리자 개요 숫자의 기간 경계 — 한국 시간(KST, UTC+9, 서머타임 없음) 기준.
 *        예전에는 세계 표준시(UTC) 1일로 잘라서, 한국 시간으로는 1일 오전 9시부터 이번 달로 셌다.
 *        비교 기간은 '지난달 같은 기간'이다 — 이번 달 1일~지금까지와, 지난달 1일~같은 경과 시간까지를 비교한다
 *        (예전엔 지난달 한 달 전체와 비교해 월초마다 늘 줄어든 것처럼 보였다).
 *        지난달이 더 짧으면(3월 31일 ↔ 2월) 지난달 끝에서 자른다. 올해/작년도 같은 방식.
 */

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 개요 숫자에 쓰는 기간 경계(모두 ISO 문자열, DB의 timestamptz와 바로 비교) */
export interface OverviewPeriods {
  /** 이번 달 1일 0시(KST) */
  monthStart: string
  /** 지난달 1일 0시(KST) */
  prevMonthStart: string
  /** 지난달 같은 기간의 끝 — 지난달 1일 + (지금 − 이번 달 1일), 단 이번 달 1일을 넘지 않음 */
  prevMonthCut: string
  /** 올해 1월 1일 0시(KST) */
  yearStart: string
  /** 작년 1월 1일 0시(KST) */
  prevYearStart: string
  /** 작년 같은 기간의 끝 — 작년 1월 1일 + (지금 − 올해 1월 1일), 단 올해 1월 1일을 넘지 않음 */
  prevYearCut: string
}

/**
 * @함수명: kstOverviewPeriods
 * @설명: 지금 시각으로 이번 달·지난달 같은 기간·올해·작년 같은 기간의 경계를 한국 시간 기준으로 계산합니다.
 * @매개변수: now - 기준 시각(기본: 지금)
 * @반환값: 기간 경계 묶음
 */
export function kstOverviewPeriods(now: Date = new Date()): OverviewPeriods {
  const nowMs = now.getTime()
  const kst = new Date(nowMs + KST_OFFSET_MS) // 한국 달력의 연·월을 읽기 위한 이동(UTC 필드로 읽는다)
  const y = kst.getUTCFullYear()
  const m = kst.getUTCMonth()

  // KST 자정 = 그 날짜의 UTC 자정 − 9시간
  const monthStartMs = Date.UTC(y, m, 1) - KST_OFFSET_MS
  const prevMonthStartMs = Date.UTC(y, m - 1, 1) - KST_OFFSET_MS
  const yearStartMs = Date.UTC(y, 0, 1) - KST_OFFSET_MS
  const prevYearStartMs = Date.UTC(y - 1, 0, 1) - KST_OFFSET_MS

  const prevMonthCutMs = Math.min(prevMonthStartMs + (nowMs - monthStartMs), monthStartMs)
  const prevYearCutMs = Math.min(prevYearStartMs + (nowMs - yearStartMs), yearStartMs)

  const iso = (ms: number) => new Date(ms).toISOString()
  return {
    monthStart: iso(monthStartMs),
    prevMonthStart: iso(prevMonthStartMs),
    prevMonthCut: iso(prevMonthCutMs),
    yearStart: iso(yearStartMs),
    prevYearStart: iso(prevYearStartMs),
    prevYearCut: iso(prevYearCutMs),
  }
}
