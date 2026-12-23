/**
 * @파일: lib/naver-link.ts
 * @설명: 네이버로 들어온 사람을 어떻게 할지 정하는 규칙(대표님 결정 2026-12-23: 기존 회원에 자동 연결하지 않는다).
 *        네이버는 이메일 확인 여부를 알려 주지 않으므로, 이메일이 같다는 것만으로 남의 계정에 이어 주면 안 된다.
 *
 *        ★ Supabase는 브리지가 돌려준 이유를 화면까지 넘기지 않는다. 구별해 넘어오는 글은 두 가지뿐이다(supabase/auth v2.200.0 원본).
 *          브리지가 오류로 답함       → "Error getting user profile from external provider" → 「다시 시도해 주세요」
 *          정상 답인데 이메일이 없음  → "Error getting user email from external provider"   → 「이미 가입된 이메일입니다」
 *        그래서 이미 가입된 이메일이면 이메일을 빼고 답한다. 어느 쪽이든 로그인은 되지 않는다.
 *        ★ Supabase의 네이버 설정에서 「이메일 없이도 허용」(email_optional)을 켜지 말 것. 켜면 이메일 없는 회원이 생긴다.
 *        순수 함수만 둔다(검사: scripts/check-naver-link.mjs).
 */

/** pass = 그대로 로그인·가입 / taken = 이미 가입된 이메일이라 막음 / retry = 확인하지 못해 막음 */
export type NaverDecision = 'pass' | 'taken' | 'retry'

/**
 * @함수명: decideNaver
 * @설명: DB 조회 결과(naver_link_state)로 처리 방법을 정합니다. 아는 값이 아니거나 조회가 실패하면 연결하지 않습니다.
 * @매개변수: state - 조회 결과 / failed - 조회가 실패했는지 / hasEmail - 네이버가 이메일을 줬는지
 */
export function decideNaver(state: unknown, failed: boolean, hasEmail: boolean): NaverDecision {
  // 네이버가 이메일을 주지 않으면 지금까지도 로그인되지 않았다. 「이미 가입된 이메일」로 잘못 안내하지 않게 오류로 답한다
  if (failed || !hasEmail) return 'retry'
  if (state === 'linked' || state === 'new') return 'pass'
  return state === 'taken' ? 'taken' : 'retry'
}
