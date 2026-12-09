'use client'

/**
 * @컴포넌트: RequiredConsent
 * @설명: 회원가입 필수 동의 체크 — 이용약관·개인정보 수집 동의와 만 14세 이상 확인을 한 칸으로 받는다.
 *        이메일 가입과 소셜 가입 버튼 모두 이 체크가 있어야 진행된다(RegisterForm이 판정).
 *        2026-12-09: 「가입하면 동의한 것으로 간주」 문구만 있던 것을 실제 체크로 바꿈.
 * @매개변수:
 *   checked  - 체크 여부
 *   onChange - 체크 변경 콜백
 *   missing  - 체크 없이 가입을 시도했는지(true면 빨간 안내를 보여 준다)
 */
export default function RequiredConsent({
  checked,
  onChange,
  missing,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  missing: boolean
}) {
  const showWarning = missing && !checked
  return (
    <div className={`mb-6 rounded-md border px-4 py-3 ${showWarning ? 'border-seal/50 bg-seal/5' : 'border-rule bg-paper-raised'}`}>
      <label className="flex items-start gap-2.5 text-sm text-ink cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-pen"
        />
        <span className="leading-relaxed">
          <b>(필수)</b>{' '}
          <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className="underline text-ink-soft hover:text-ink">이용약관</a>
          과{' '}
          <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className="underline text-ink-soft hover:text-ink">개인정보 수집·이용</a>
          에 동의하며, 만 14세 이상입니다.
        </span>
      </label>
      {showWarning && (
        <p className="text-xs text-seal mt-2">가입하려면 필수 항목에 체크해 주세요.</p>
      )}
    </div>
  )
}
