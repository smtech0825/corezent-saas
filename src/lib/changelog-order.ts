/**
 * @파일: lib/changelog-order.ts
 * @설명: 업데이트 내역의 판 차례 — 화면·RSS·관리자가 같은 기준을 쓴다(단일 출처).
 *        DB의 글자 차례로는 같은 날 나온 v0.20.10이 v0.20.9 아래로 간다(2027-01-02 대표님 승인으로 고침).
 */

/**
 * @함수명: byNewestRelease
 * @설명: 최신 판이 앞에 오게 견줍니다. 날짜가 먼저이고, 같은 날이면 판 번호를 숫자로 봅니다.
 * @매개변수: a, b - 견줄 두 판(출시일 YYYY-MM-DD, 판 이름)
 * @반환값: 배열 sort에 쓰는 수(음수면 a가 앞)
 */
export function byNewestRelease(
  a: { release_date: string; version: string },
  b: { release_date: string; version: string },
): number {
  return b.release_date.localeCompare(a.release_date)
    || b.version.localeCompare(a.version, 'en', { numeric: true })
}
