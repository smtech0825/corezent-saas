'use client'

/**
 * @컴포넌트: RegisterForm
 * @설명: 회원가입 페이지 — 법적 문서 링크 연결
 *        이메일 가입 시 이메일 인증 필수, Google / GitHub OAuth 지원
 *        필수 동의(약관·개인정보·만 14세)는 이메일·소셜 가입 모두 체크해야 진행(RequiredConsent).
 *        마케팅 수신은 이메일 가입 폼의 선택 체크 → 가입 메타데이터 → handle_new_user가 profiles에 반영(070).
 */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { isRateLimited } from '@/lib/auth-error'
import { normalizeKoreanPhone, formatPhoneForDisplay } from '@/lib/phone'
import { rememberProvider } from '@/lib/auth-callback-error'
import AuthSocialButton from '../_components/AuthSocialButton'
import { EVENT, trackEvent } from '@/lib/analytics-events'
import { SIGNUP_TRACKED_KEY } from '@/lib/signup-tracking'
import AuthBrand from '../_components/AuthBrand'
import { validatePassword, PASSWORD_RULE_TEXT } from '@/lib/password'
import RequiredConsent from './RequiredConsent'

export default function RegisterForm() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [oauthLoading, setOauthLoading] = useState<'google' | 'github' | 'kakao' | 'naver' | null>(null)
  const [error, setError] = useState('')
  // 필수 동의(약관·개인정보·만 14세) / 체크 없이 시도했는지 / 마케팅 수신(선택, 기본 꺼짐)
  const [agreeRequired, setAgreeRequired] = useState(false)
  const [consentMissing, setConsentMissing] = useState(false)
  const [agreeMarketing, setAgreeMarketing] = useState(false)

  const supabase = createClient()

  // 이메일 회원가입
  async function handleRegister(e: React.FormEvent) {
    e.preventDefault()

    if (!agreeRequired) {
      setConsentMissing(true)
      setError('가입하려면 맨 위 필수 항목에 체크해 주세요.')
      return
    }

    // 전화번호 필수 + 형식 검증(정규화 결과가 null이면 유효하지 않음)
    const normalizedPhone = normalizeKoreanPhone(phone)
    if (!normalizedPhone) {
      setError('올바른 휴대폰 번호를 입력해 주세요. (예: 010-1234-5678)')
      return
    }
    const pwError = validatePassword(password)
    if (pwError) {
      setError(pwError)
      return
    }

    setLoading(true)
    setError('')

    // inactive(탈퇴) 계정 이메일 재가입 차단 사전 확인
    try {
      const res = await fetch('/api/auth/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const { status: emailStatus } = await res.json()
      if (emailStatus === 'inactive') {
        setError('이 계정은 비활성화되었습니다. 고객센터에 문의해 주세요.')
        setLoading(false)
        return
      }
    } catch { /* 네트워크 오류 시 가입 진행 허용 */ }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // phone은 정규화된 숫자만(01012345678) 저장 — 보호영역 진입 시 profiles로 동기화됨
        data: { name, phone: normalizedPhone, marketing_opt_in: agreeMarketing },
        emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      },
    })

    if (error) {
      if (error.message.includes('already registered')) {
        setError('이미 가입된 이메일입니다. 로그인해 주세요.')
      } else if (isRateLimited(error.message)) {
        // 가입 메일 발송 한도에 걸린 경우 — 입력값 문제가 아니므로 그렇게 안내하지 않는다.
        console.error('[register] 회원가입 실패(요청 과다):', error.message)
        setError('요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.')
      } else {
        // 원문은 영문이라 화면에 내보내지 않는다. 사유는 브라우저 기록에만 남긴다.
        console.error('[register] 회원가입 실패:', error.message)
        setError('회원가입에 실패했습니다. 입력하신 이메일과 비밀번호를 확인한 뒤 다시 시도해 주세요.')
      }
      setLoading(false)
      return
    }

    // 가입 요청 성공 — 흐름 측정(개인정보 없이 방식만). 소셜 가입은 콜백 경유
    // SignupTracker가 같은 sign_up 사건으로 집계한다(2026-08-15 해소).
    // 브라우저 1회 표식을 여기서도 남긴다 — 이메일 가입 직후 5분 안에 같은 이메일로
    // 소셜을 연결해 로그인하면 콜백이 신규로 볼 수 있어, 표식이 이중 계수를 막는다.
    trackEvent(EVENT.SIGN_UP, { method: 'email' })
    try { localStorage.setItem(SIGNUP_TRACKED_KEY, String(Date.now())) } catch { /* 저장소 불가 — 무시 */ }

    // 이메일 확인이 비활성(대시보드 설정)이면 signUp이 즉시 세션을 반환한다 → 이미 로그인 상태.
    // 이 경우 코드 없는 인증 화면에 가두지 않고 바로 대시보드로 보낸다.
    if (data.session) {
      router.push('/dashboard')
      router.refresh()
      return
    }

    // 가입 요청 성공 → 6자리 인증코드 입력 화면으로 이동(이메일 인증 후 자동 로그인)
    router.push(`/auth/verify?email=${encodeURIComponent(email)}&next=${encodeURIComponent('/dashboard')}`)
  }

  // OAuth 가입
  async function handleOAuth(provider: 'google' | 'github' | 'kakao' | 'naver') {
    // 소셜 가입도 필수 동의 체크가 있어야 진행한다(안내는 동의 칸 안에 표시)
    if (!agreeRequired) {
      setConsentMissing(true)
      return
    }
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
        redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      },
    })

    if (error) {
      console.error('[register] 소셜 가입 시작 실패:', error.message)
      setError('소셜 가입을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.')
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

          <h1 className="text-2xl font-serif font-black text-ink mb-1">계정 만들기</h1>
          <p className="text-ink-soft text-sm mb-8">
            이미 계정이 있으신가요?{' '}
            <Link href="/auth/login" className="text-pen hover:underline">
              로그인
            </Link>
          </p>

          {/* 필수 동의 — 소셜·이메일 가입 모두에 적용되므로 맨 위에 둔다 */}
          <RequiredConsent checked={agreeRequired} onChange={setAgreeRequired} missing={consentMissing} />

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
          </div>

          {/* 구분선 */}
          <div className="flex items-center gap-3 mb-6">
            <div className="flex-1 h-px bg-rule" />
            <span className="text-xs text-ink-faint">또는 이메일로 계속하기</span>
            <div className="flex-1 h-px bg-rule" />
          </div>

          {/* 이메일 폼 (자동완성 차단 — 가입 화면은 항상 빈칸으로 시작) */}
          <form onSubmit={handleRegister} autoComplete="off" className="flex flex-col gap-4">
            <div>
              <label htmlFor="register-f1" className="block text-sm text-ink-soft mb-1.5">이름</label>
              <input id="register-f1"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="이름을 입력하세요"
                required
                autoComplete="off"
                className="w-full bg-paper-raised border border-rule rounded-md px-4 py-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-pen focus:ring-2 focus:ring-pen/15 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="register-f2" className="block text-sm text-ink-soft mb-1.5">이메일</label>
              <input id="register-f2"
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
              <label htmlFor="register-f3" className="block text-sm text-ink-soft mb-1.5">휴대폰 번호</label>
              <input id="register-f3"
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="010-1234-5678"
                required
                className="w-full bg-paper-raised border border-rule rounded-md px-4 py-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-pen focus:ring-2 focus:ring-pen/15 transition-colors"
              />
              {phone.length > 0 && (
                <p className={`text-xs mt-1.5 ${normalizeKoreanPhone(phone) ? 'text-emerald-600' : 'text-ink-faint'}`}>
                  {normalizeKoreanPhone(phone)
                    ? `확인: ${formatPhoneForDisplay(normalizeKoreanPhone(phone))}`
                    : '숫자만 입력하거나 010-1234-5678 형식으로 입력해 주세요.'}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="register-password" className="block text-sm text-ink-soft mb-1.5">비밀번호</label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={PASSWORD_RULE_TEXT}
                  required
                  minLength={8}
                  autoComplete="new-password"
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
              {/* 비밀번호 강도 표시 */}
              {password.length > 0 && (
                <div className="flex gap-1 mt-2">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        password.length >= i * 4
                          ? i === 1 ? 'bg-seal'
                          : i === 2 ? 'bg-amber-500'
                          : 'bg-emerald-600'
                          : 'bg-rule'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {error && (
              <p className="text-sm text-seal bg-seal/5 border border-seal/30 rounded-md px-4 py-2.5">
                {error}
              </p>
            )}

            {/* 마케팅 수신 — 선택. 체크하지 않으면 받지 않음(정보통신망법: 본인 동의 필요). 소셜 가입자는 설정에서 켠다 */}
            <label className="flex items-start gap-2.5 text-xs text-ink-soft leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                checked={agreeMarketing}
                onChange={(e) => setAgreeMarketing(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-pen"
              />
              <span>(선택) 새 기능·할인 안내 메일을 받겠습니다. 나중에 설정에서 바꿀 수 있습니다.</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-pen text-white font-semibold py-3 rounded-md text-sm hover:bg-pen-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading && <Loader2 size={15} className="animate-spin" />}
              {loading ? '가입하는 중...' : '가입하기'}
            </button>
          </form>
        </div>
      </main>

      {/* 오른쪽: 브랜드 영역 */}
      <AuthBrand />
    </div>
  )
}
