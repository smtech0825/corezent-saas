/**
 * @파일: dashboard/licenses/LicenseGuide.tsx
 * @설명: 내 라이선스 화면 위의 짧은 사용 안내(지니워크 키가 있을 때만).
 *        「키를 어디에 넣나·몇 대까지·PC를 바꾸면」 문의가 실제로 들어와 화면에서 바로 답한다.
 *        문구 근거: 인증 절차 = lib/license-mail.ts의 「라이선스 인증」 단계,
 *        PC 변경 = 아래 목록의 [PC 변경](PcChangeStrip, 수정계획 4-3) → 횟수를 다 쓰면 문의 유형 'pc_change'.
 *        처리 시간 등 확인 안 된 내용은 쓰지 않는다.
 */

import Link from 'next/link'

/**
 * @함수명: LicenseGuide
 * @설명: 키 입력 방법·사용 대수 확인 위치·PC 변경 방법을 세 줄로 안내합니다.
 * @반환값: 안내 상자
 */
export default function LicenseGuide() {
  return (
    <div className="mb-6 rounded-card border border-rule bg-paper-shade/60 px-5 py-4 text-sm leading-relaxed text-ink-soft">
      <p className="mb-1.5 font-semibold text-ink">지니워크 사용 방법</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          지니워크를 설치하고 앱을 켠 뒤 라이선스 키를 입력하고 <b className="text-ink">[인증하기]</b>를 누르세요.
          키는 아래 목록의 복사 버튼으로 복사할 수 있습니다.
        </li>
        <li>쓸 수 있는 PC 대수는 제품 이름 아래 옵션(예: 1PC용)에 적혀 있습니다.</li>
        <li>
          PC를 바꾸실 때는 아래 목록의 <b className="text-ink">[PC 변경]</b>을 누른 뒤 새 PC에서 키를 넣어 인증하세요.
          남은 횟수를 다 쓰셨으면{' '}
          <Link href="/dashboard/support" className="text-pen underline underline-offset-2 hover:text-pen-dark">
            고객지원
          </Link>
          으로 문의해 주세요.
        </li>
      </ul>
    </div>
  )
}
