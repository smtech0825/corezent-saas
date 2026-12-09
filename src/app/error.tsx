'use client'

/**
 * @파일: app/error.tsx
 * @설명: 전역 에러 바운더리 — 페이지 렌더링 중 예외 발생 시 한국어 안내 화면 표시.
 *        다른 공개 화면과 같은 페이퍼 테마(not-found.tsx와 같은 버튼 모양)를 쓴다.
 */

import { useEffect } from 'react'
import { AlertTriangle, RefreshCw, Home } from 'lucide-react'
import Link from 'next/link'

/**
 * @함수명: GlobalError
 * @설명: 렌더링 오류가 났을 때 다시 시도·홈 이동을 안내합니다. 오류 원문 대신 식별번호만 보여줍니다.
 * @매개변수: error - 발생한 오류(digest는 서버 기록 대조용), reset - 다시 그리기 함수
 * @반환값: 오류 안내 화면
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[app] error:', error)
  }, [error])

  return (
    <div className="theme-paper min-h-screen bg-paper font-sans text-ink flex items-center justify-center px-6">
      <div className="text-center max-w-sm">
        <div className="w-14 h-14 rounded-full bg-paper-shade border border-rule flex items-center justify-center mx-auto mb-6">
          <AlertTriangle size={24} className="text-mark" />
        </div>
        <h2 className="text-xl font-bold text-ink font-serif mb-2">문제가 발생했습니다</h2>
        <p className="text-sm text-ink-soft mb-4 leading-relaxed">
          페이지를 불러오는 중 예상치 못한 오류가 발생했습니다.
        </p>
        {/* 오류 원문은 영문이라 화면에 내보내지 않는다(위 useEffect가 브라우저 기록에 남긴다).
            문의 시 서버 기록과 대조할 수 있는 식별번호만 남긴다. */}
        <p className="text-xs text-ink-faint font-mono bg-paper-shade border border-rule rounded-md px-4 py-3 mb-6 break-all">
          식별번호 {error.digest ?? '없음'}
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={reset}
            className="inline-flex items-center justify-center gap-2 bg-mark text-white font-semibold text-sm px-6 py-3 rounded-md hover:brightness-95 transition-colors"
          >
            <RefreshCw size={14} />
            다시 시도
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 border border-rule text-ink font-medium text-sm px-6 py-3 rounded-md hover:border-mark/40 transition-colors"
          >
            <Home size={14} />
            홈으로 가기
          </Link>
        </div>
      </div>
    </div>
  )
}
