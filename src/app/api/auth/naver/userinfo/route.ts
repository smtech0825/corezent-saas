/**
 * @파일: api/auth/naver/userinfo/route.ts
 * @설명: 네이버 UserInfo 브리지. Supabase Custom OAuth(Manual)는 UserInfo 응답의
 *        표준 클레임(sub·email·name)을 최상위에서 읽는데, 네이버 /v1/nid/me는
 *        데이터를 `response` 아래에 중첩해 주기 때문에 Supabase가 email/식별자를 못 찾아
 *        로그인이 실패한다("Error getting user email from external provider").
 *        이 브리지가 Supabase의 Bearer 토큰을 네이버로 그대로 전달하고, 네이버의
 *        중첩 응답을 표준 클레임으로 평탄화해 반환한다.
 *        → Supabase Custom OAuth Provider의 UserInfo URL을 이 경로로 설정한다.
 *        기존 회원과 이메일이 같으면 자동으로 연결되지 않게 여기서 막는다(규칙: lib/naver-link.ts).
 *
 * 보안: 유효한 네이버 access token(Authorization: Bearer)이 없으면 네이버가 401을 주므로
 *       토큰 없는 호출은 아무 정보도 반환하지 않는다(별도 시크릿 불필요, server-to-server 호출).
 */

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { decideNaver } from '@/lib/naver-link'

export const dynamic = 'force-dynamic'

/** 네이버 사용자정보 API 응답 형태(필요한 필드만) */
interface NaverMeResponse {
  resultcode?: string
  message?: string
  response?: {
    id?: string
    email?: string | null
    name?: string | null
    nickname?: string | null
    mobile?: string | null
    mobile_e164?: string | null
  }
}

/**
 * @함수명: GET
 * @설명: Supabase가 보낸 Authorization(Bearer 네이버 토큰)으로 네이버 /v1/nid/me를 호출하고,
 *        중첩된 response를 표준 OIDC 유사 클레임으로 평탄화해 반환한다.
 * @매개변수: req - Authorization 헤더를 포함한 요청
 * @반환값: { sub, email, email_verified, name, preferred_username, mobile, mobile_e164 } JSON
 */
export async function GET(req: NextRequest) {
  const authorization = req.headers.get('authorization')
  if (!authorization) {
    return NextResponse.json({ error: 'missing_authorization' }, { status: 401 })
  }

  let data: NaverMeResponse
  try {
    const res = await fetch('https://openapi.naver.com/v1/nid/me', {
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) {
      return NextResponse.json({ error: 'naver_userinfo_failed' }, { status: res.status })
    }
    data = (await res.json()) as NaverMeResponse
  } catch {
    return NextResponse.json({ error: 'naver_userinfo_unreachable' }, { status: 502 })
  }

  const r = data.response
  // 네이버가 정상 응답(resultcode '00')이고 고유 식별자(id)가 있어야 로그인 성립
  if (data.resultcode !== '00' || !r?.id) {
    return NextResponse.json({ error: 'naver_invalid_response' }, { status: 502 })
  }

  // 이미 연결된 회원과 새로 가입하는 사람만 통과시킨다. 조회에 실패하면 연결될 수 있으므로 통과시키지 않는다.
  const sub = String(r.id)
  const { data: state, error } = await createAdminClient()
    .rpc('naver_link_state', { p_sub: sub, p_email: r.email ?? '' })
    .abortSignal(AbortSignal.timeout(4000))
  if (error) console.error('[naver/userinfo] 회원 조회 실패:', error.code || error.name || '(코드 없음)')
  const decision = decideNaver(state, !!error, !!r.email)
  if (decision === 'retry') return NextResponse.json({ error: 'naver_link_check_failed' }, { status: 503 })
  // 이미 가입된 이메일: 이메일을 빼고 답하면 Supabase가 로그인을 멈추고, 로그인 화면이 그 사정을 안내한다
  if (decision === 'taken') return NextResponse.json({ sub })

  // 표준 클레임으로 평탄화. undefined 필드는 JSON 직렬화 시 자동 제외됨.
  // email_verified=true: 새로 가입하는 사람이 확인 메일 없이 바로 들어오게 한다. 같은 이메일의 회원이 있는 경우는 위에서 막았다.
  return NextResponse.json({
    sub,
    email: r.email ?? undefined,
    email_verified: r.email ? true : undefined,
    name: r.name ?? r.nickname ?? undefined,
    preferred_username: r.nickname ?? undefined,
    // 전화번호도 함께 노출(참고용) — 실제 profiles.phone 저장은 콜백의 provider-phone 모듈이 담당
    mobile: r.mobile ?? undefined,
    mobile_e164: r.mobile_e164 ?? undefined,
  })
}
