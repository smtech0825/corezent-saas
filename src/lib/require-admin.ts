/**
 * @파일: lib/require-admin.ts
 * @설명: 관리자 API 라우트 공통 인증·권한 가드
 *        쿠키 세션으로 로그인 사용자를 확인하고 profiles.role === 'admin' 인지 검증한다.
 *        /api/admin/* 라우트는 middleware 보호 대상이 아니므로(경로가 /api로 시작) 각 라우트가
 *        직접 이 가드를 진입부에서 호출해야 한다.
 */

import { NextResponse } from 'next/server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/** requireAdmin 결과 — 통과 시 userId, 실패 시 그대로 반환할 에러 응답 */
export type AdminGate =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse }

/**
 * @함수명: requireAdmin
 * @설명: 관리자 권한을 검증한다. 비로그인은 401, 로그인했으나 admin이 아니면 403을 반환한다.
 *        role 조회는 service role 클라이언트로 수행해 RLS 재귀 문제를 피한다(admin/layout.tsx와 동일 패턴).
 * @반환값: { ok: true, userId } 또는 { ok: false, response } — 라우트는 !ok 시 response를 즉시 반환
 */
export async function requireAdmin(): Promise<AdminGate> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  // service role key로 RLS 우회하여 role 조회
  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }

  return { ok: true, userId: user.id }
}

/**
 * @함수명: requireAdminOrThrow
 * @설명: 서버 액션(Server Action) 전용 관리자 검증. requireAdmin()과 동일한 검증(role 조회는
 *        service role로 RLS 우회)이지만, NextResponse 대신 예외를 던져 액션 함수 맨 앞에
 *        한 줄로 넣을 수 있게 한다. 서버 액션은 /admin 레이아웃의 리다이렉트를 거치지 않고
 *        직접 호출될 수 있으므로(레이아웃은 페이지 렌더링만 막지, 액션 자체를 막지는 않음)
 *        각 액션이 스스로도 이 가드를 통과해야 한다.
 * @반환값: 통과 시 관리자의 user id. 미로그인·비관리자면 즉시 throw.
 */
export async function requireAdminOrThrow(): Promise<string> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('로그인이 필요합니다.')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') throw new Error('관리자 권한이 필요합니다.')

  return user.id
}

/**
 * @함수명: requireAdminPage
 * @설명: 관리자 화면(page.tsx) 전용 검증 — 서버에서 데이터를 읽는 관리자 화면은 함수 맨 앞에서 반드시 부른다.
 *        admin/layout.tsx의 확인만으로는 막히지 않는다. 메뉴 이동 때 Next.js는 바뀐 화면 부분만 다시 그리고
 *        공통 틀(layout)은 다시 실행하지 않는다. 요청 머리글로 "틀은 이미 있다"고 알리면 로그인만 한
 *        일반 회원도 화면 부분(관리자 키로 읽은 데이터)을 받아 갈 수 있었다(2026-12-09 발견·수정).
 *        통과하지 못하면 틀과 같이 대시보드로 보낸다(로그인 안 됨은 미들웨어가 먼저 로그인 화면으로 보낸다).
 * @반환값: 관리자의 user id
 */
export async function requireAdminPage(): Promise<string> {
  try {
    return await requireAdminOrThrow()
  } catch {
    redirect('/dashboard')
  }
}
