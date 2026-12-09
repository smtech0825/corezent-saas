/**
 * @파일: lib/datetime.ts
 * @설명: 날짜/시각 표시 공용 포맷 — 한국 로케일. 화면마다 toLocaleString을 흩뿌리지 않고 이 곳에서만 관리.
 *        ⚠️ 시간대는 항상 Asia/Seoul로 고정한다 — 서버(Vercel)는 UTC라 지정하지 않으면 서버에서 그린
 *        화면만 9시간 이르게 보인다(2026-12-09 관리자 주문 상세에서 실제로 겪음). 화면마다 따로
 *        toLocale*을 쓸 때도 timeZone: 'Asia/Seoul'을 반드시 넣는다.
 */

/**
 * @함수명: formatDateTimeKR
 * @설명: 타임스탬프를 '날짜 + 시:분(24시간)'으로 표시합니다. (예: "2026. 7. 3. 14:27")
 * @매개변수: d - ISO 문자열 또는 null (없으면 "—")
 * @반환값: 포맷된 문자열
 */
export function formatDateTimeKR(d: string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

/**
 * @함수명: formatDateKR
 * @설명: 타임스탬프를 '연 월 일'로 짧게 표시합니다. (예: "2026. 7. 3.")
 * @매개변수: d - ISO 문자열 또는 null (없으면 "—")
 * @반환값: 포맷된 문자열
 */
export function formatDateKR(d: string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' })
}
