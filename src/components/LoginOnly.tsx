'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'

/**
 * @컴포넌트: LoginOnly
 * @설명: 로그인한 사람에게만 안쪽 내용을 보여 준다(화면 표시용 — 페이지 접근을 막는 것은 아니다).
 *        로그인 확인을 브라우저에서 해서, 감싸는 서버 컴포넌트(Footer 등)가 요청마다 새로 그려지지 않게 한다.
 * @매개변수: children - 로그인했을 때만 보일 내용
 */
export default function LoginOnly({ children }: { children: ReactNode }) {
  const [loggedIn, setLoggedIn] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => setLoggedIn(Boolean(data.session)))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setLoggedIn(Boolean(session)))
    return () => listener.subscription.unsubscribe()
  }, [])

  return loggedIn ? <>{children}</> : null
}
