'use client'

/**
 * @컴포넌트: LoginForm
 * @설명: 로그인 페이지 — 왼쪽 폼 / 오른쪽 로고+슬로건
 *        이메일+비밀번호, Google OAuth, GitHub OAuth 지원
 */

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import AuthSocialButton from '../_components/AuthSocialButton'
import AuthBrand from '../_components/AuthBrand'
import { safeInternalPath } from '@/lib/validate'
import {
  authCallbackMessage,
  classifyProviderError,
  readProviderErrorCode,
  readProviderErrorDescription,
  refineReason,
  rememberProvider,
  type AuthCallbackReason,
} from '@/lib/auth-callback-error'
import { isWrongPassword, isRateLimited } from '@/lib/auth-error'

/** "아이디 저장" 이메일 보관 localStorage 키 */
const SAVED_EMAIL_KEY = 'corezent_saved_email'

/**
 * @함수명: reasonFromHash
 * @설명: 주소의 # 뒤에 실려 온 오류를 읽어 실패 종류를 다시 판정합니다.
 *        인증 제공자가 오류를 # 뒤에 붙여 보내는 경우가 있는데, 그 부분은 서버로 전달되지
 *        않아 콜백이 볼 수 없습니다. 그래서 브라우저에서 한 번 더 본다.
 *        판정 규칙은 서버와 같은 것(lib/auth-callback-error.ts)을 쓴다.
 * @반환값: 판정된 실패 종류. 판단할 수 없으면 null(서버 판정을 그대로 둔다)
 */
function reasonFromHash(): AuthCallbackReason | null {
  if (typeof window === 'undefined') return null
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) return null
  // 읽는 키·판정 순서 모두 서버와 같은 것을 쓴다(lib/auth-callback-error.ts).
  // 오류 설명까지 함께 본다 — 만료 링크와 소셜 취소가 같은 코드로 올 수 있다.
  const params = new URLSearchParams(raw)
  return classifyProviderError(readProviderErrorCode(params), readProviderErrorDescription(params))
}

export default function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  // 주소로 넘어온 이동 경로는 그대로 믿지 않는다 — 바깥 주소면 조용히 홈으로 보낸다.
  // (가짜 사이트 주소를 붙인 로그인 링크가 돌면 로그인 직후 그쪽으로 넘어가기 때문)
  const redirect = safeInternalPath(searchParams.get('redirect'), '/')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [oauthLoading, setOauthLoading] = useState<'google' | 'github' | 'kakao' | 'naver' | null>(null)
  const [error, setError] = useState('')
  // 미인증(이메일 확인 전) 계정으로 로그인 시도 시 재전송 경로 노출
  const [needsConfirm, setNeedsConfirm] = useState(false)
  const [resendLoading, setResendLoading] = useState(false)
  // "아이디 저장" — 체크 시에만 이메일을 localStorage에 보관하고 다음 방문 시 채운다.
  const [rememberId, setRememberId] = useState(false)

  const supabase = createClient()

  // 저장된 아이디(이메일) 불러오기 — 저장돼 있을 때만 채우고 체크박스도 켠다.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SAVED_EMAIL_KEY)
      if (saved) {
        setEmail(saved)
        setRememberId(true)
      }
    } catch { /* localStorage 접근 불가 시 무시 */ }
  }, [])

  // 인증 콜백이 실패해 돌아온 경우 — 한국어로 알리고 주소창에서 표시를 지운다.
  // (예전에는 주소에 영문 원문만 남고 화면에는 아무 설명이 없어, 손님이 같은 버튼만 계속 눌렀다)
  useEffect(() => {
    const code = searchParams.get('error')
    if (!code) return

    // 서버가 정한 종류를 기본으로 쓰되, # 뒤에 만료 표시가 실려 왔으면 그쪽을 따른다.
    // 서버는 # 뒤를 볼 수 없어 일반 안내로 떨어지기 때문이다.
    setError(authCallbackMessage(refineReason(reasonFromHash() ?? code)))

    // 이동 경로(redirect)는 남기고 오류 표시만 지운다 — 새로고침·링크 공유 시 남지 않게.
    // # 뒤 영문 표시도 함께 사라진다.
    //
    // 화면 이동(router.replace)이 아니라 주소창만 고쳐 쓴다. 로그인 상태에서 이 안내를
    // 보고 있을 때 화면을 다시 이동시키면, 미들웨어가 "로그인했는데 로그인 화면에 있다"고
    // 보고 대시보드로 보내 버려 안내를 읽을 새가 없다.
    const params = new URLSearchParams(searchParams.toString())
    params.delete('error')
    const query = params.toString()
    window.history.replaceState(null, '', query ? `/auth/login?${query}` : '/auth/login')
  }, [searchParams])

  // 이메일+비밀번호 로그인
  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setNeedsConfirm(false)

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      // 이메일 미인증 계정: 인증 코드 재전송 경로 안내(기존 확인 계정 로그인은 영향 없음)
      const isUnconfirmed =
        error.message === 'Email not confirmed' ||
        (error as { code?: string }).code === 'email_not_confirmed'
      if (isUnconfirmed) {
        setNeedsConfirm(true)
        setError('이메일 인증이 완료되지 않았습니다. 가입 시 받은 6자리 코드로 인증해 주세요.')
      } else {
        // 원문은 영문이라 화면에 내보내지 않는다. 사유는 브라우저 기록에만 남긴다.
        console.error('[login] 로그인 실패:', error.message)
        if (isWrongPassword(error.message)) {
          setError('이메일 또는 비밀번호가 올바르지 않습니다.')
        } else if (error.message.toLowerCase().includes('banned')) {
          // 탈퇴 계정은 같은 이메일로 재가입도 막혀 있다(api/auth/check-email).
          // 회원가입 화면과 같은 안내로 맞춘다. (이 판정은 이 화면에만 있어 사본이 없다)
          setError('이 계정은 비활성화되었습니다. 고객센터에 문의해 주세요.')
        } else if (isRateLimited(error.message)) {
          setError('요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.')
        } else {
          setError('로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.')
        }
      }
      setLoading(false)
      return
    }

    // "아이디 저장" 처리 — 체크 시 이메일 보관, 아니면 제거(다음 방문 시 빈칸)
    try {
      if (rememberId) localStorage.setItem(SAVED_EMAIL_KEY, email)
      else localStorage.removeItem(SAVED_EMAIL_KEY)
    } catch { /* localStorage 접근 불가 시 무시 */ }

    router.push(redirect)
    router.refresh()
  }

  // 미인증 계정: 인증 코드 재전송 후 검증 페이지로 이동
  async function handleResendConfirm() {
    if (!email) {
      setError('이메일을 입력해 주세요.')
      return
    }
    setResendLoading(true)
    setError('')

    const { error } = await supabase.auth.resend({ type: 'signup', email })
    setResendLoading(false)

    if (error) {
      // 원문은 영문이라 화면에 내보내지 않는다. 사유는 브라우저 기록에만 남긴다.
      console.error('[login] 인증 메일 재전송 실패:', error.message)
      setError(
        isRateLimited(error.message)
          ? '잠시 후 다시 시도해 주세요. (재전송 간격 제한)'
          : '인증 메일을 다시 보내지 못했습니다. 잠시 후 다시 시도해 주세요.',
      )
      return
    }
    router.push(`/auth/verify?email=${encodeURIComponent(email)}&next=${encodeURIComponent(redirect)}`)
  }

  // OAuth 로그인 (Kakao / Naver / Google / GitHub)
  async function handleOAuth(provider: 'google' | 'github' | 'kakao' | 'naver') {
    setOauthLoading(provider)
    setError('')
    rememberProvider(provider)

    // 네이버는 Supabase Custom OAuth Provider 식별자(custom:naver)로 위임
    const oauthProvider = provider === 'naver' ? 'custom:naver' : provider

    // ⚠️ 카카오 scope 주의: Supabase(GoTrue) 내장 Kakao provider는
    //    account_email·profile_image·profile_nickname을 "기본 scope로 하드코딩"하고,
    //    클라이언트가 넘긴 scopes는 덮어쓰지 않고 뒤에 덧붙이기만 한다.
    //    → 프론트에서 profile_image를 제거할 수 없다. "Invalid scope: profile_image"는
    //    카카오 디벨로퍼스 > 카카오 로그인 > 동의항목에서 '프로필 사진'을 사용(선택 동의)으로
    //    설정해야 사라진다(코드로 해결 불가). 그래서 여기서 scopes를 지정하지 않는다.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: oauthProvider,
      options: {
        redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback?redirect=${encodeURIComponent(redirect)}`,
      },
    })

    if (error) {
      console.error('[login] 소셜 로그인 시작 실패:', error.message)
      setError('소셜 로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.')
      setOauthLoading(null)
    }
  }

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex">
      {/* 왼쪽: 폼 영역 */}
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          {/* 모바일 로고 */}
          <div className="lg:hidden mb-8 text-center">
            <Link href="/" className="inline-flex items-center gap-2 font-bold text-xl text-ink">
              <span className="w-7 h-7 rounded border-[1.5px] border-seal flex items-center justify-center text-seal font-black -rotate-3">C</span>
              CoreZent
            </Link>
          </div>

          <h1 className="text-2xl font-serif font-black text-ink mb-1">다시 오신 것을 환영합니다</h1>
          <p className="text-ink-soft text-sm mb-8">
            계정이 없으신가요?{' '}
            <Link href="/auth/register" className="text-pen hover:underline">
              회원가입
            </Link>
          </p>

          {/* 로그인이 필요한 화면(업데이트 내역·고객지원 등)에서 넘어온 경우 이유를 밝힌다.
              메뉴·푸터 링크든 주소를 직접 친 경우든 모두 이 화면으로 모이므로 안내도 여기 한 곳에 둔다.
              (이전에는 아무 설명 없이 로그인 화면으로 튕겨 손님이 이유를 알 수 없었다) */}
          {redirect !== '/' && (
            <p className="text-sm text-pen bg-pen/5 border border-pen/30 rounded-md px-4 py-2.5 mb-6">
              로그인이 필요합니다. 로그인하면 보시려던 화면으로 이동합니다.
            </p>
          )}

          {/* OAuth 버튼 */}
          <div className="flex flex-col gap-3 mb-6">
            <AuthSocialButton
              provider="kakao"
              label="카카오로 계속하기"
              loading={oauthLoading === 'kakao'}
              onClick={() => handleOAuth('kakao')}
            />
            {/* 네이버: Supabase Custom OAuth의 UserInfo URL을 브리지(/api/auth/naver/userinfo)로
                설정해 네이버 중첩 응답을 표준 클레임으로 평탄화 → 로그인 정상화. */}
            <AuthSocialButton
              provider="naver"
              label="네이버로 계속하기"
              loading={oauthLoading === 'naver'}
              onClick={() => handleOAuth('naver')}
            />
            <AuthSocialButton
              provider="google"
              label="Google로 계속하기"
              loading={oauthLoading === 'google'}
              onClick={() => handleOAuth('google')}
            />
            <AuthSocialButton
              provider="github"
              label="GitHub로 계속하기"
              loading={oauthLoading === 'github'}
              onClick={() => handleOAuth('github')}
            />
            {/* 소셜로 처음 로그인하면 가입이 함께 진행된다 — 가입 화면의 필수 동의와 같은 내용을 알린다 */}
            <p className="text-xs text-ink-faint leading-relaxed">
              처음 이용하시면 가입이 함께 진행되며,{' '}
              <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">이용약관</a>과{' '}
              <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">개인정보 수집·이용</a>에
              동의하고 만 14세 이상임을 확인한 것으로 봅니다.
            </p>
          </div>

          {/* 구분선 */}
          <div className="flex items-center gap-3 mb-6">
            <div className="flex-1 h-px bg-rule" />
            <span className="text-xs text-ink-faint">또는 이메일로 계속하기</span>
            <div className="flex-1 h-px bg-rule" />
          </div>

          {/* 이메일 폼 (자동완성 차단 — 저장은 "아이디 저장"으로만 제어) */}
          <form onSubmit={handleEmailLogin} autoComplete="off" className="flex flex-col gap-4">
            <div>
              <label htmlFor="login-email" className="block text-sm text-ink-soft mb-1.5">이메일</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="off"
                className="w-full bg-paper-raised border border-rule rounded-md px-4 py-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-pen focus:ring-2 focus:ring-pen/15 transition-colors"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-sm text-ink-soft">비밀번호</label>
                <Link href="/auth/reset-password" className="text-xs text-pen hover:underline">
                  비밀번호를 잊으셨나요?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoComplete="off"
                  className="w-full bg-paper-raised border border-rule rounded-md px-4 py-3 pr-10 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-pen focus:ring-2 focus:ring-pen/15 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink-soft transition-colors focus-visible:ring-2 focus-visible:ring-pen/40 rounded"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* 아이디 저장 */}
            <label className="flex items-center gap-2 text-sm text-ink-soft cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberId}
                onChange={(e) => setRememberId(e.target.checked)}
                className="w-4 h-4 rounded border-rule text-pen focus:ring-2 focus:ring-pen/30"
              />
              아이디 저장
            </label>

            {error && (
              <p className="text-sm text-seal bg-seal/5 border border-seal/30 rounded-md px-4 py-2.5">
                {error}
              </p>
            )}

            {/* 미인증 계정: 인증 코드 재전송 경로 */}
            {needsConfirm && (
              <button
                type="button"
                onClick={handleResendConfirm}
                disabled={resendLoading}
                className="w-full border border-pen/40 text-pen font-semibold py-3 rounded-md text-sm hover:bg-pen/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {resendLoading && <Loader2 size={15} className="animate-spin" />}
                {resendLoading ? '코드 전송 중...' : '인증 코드 받고 인증하기 →'}
              </button>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-pen text-white font-semibold py-3 rounded-md text-sm hover:bg-pen-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? '로그인 중...' : '로그인'}
            </button>
          </form>
        </div>
      </main>

      {/* 오른쪽: 브랜드 영역 (lg 이상에서만 표시) */}
      <AuthBrand />
    </div>
  )
}
