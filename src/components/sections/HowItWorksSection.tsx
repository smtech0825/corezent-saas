/**
 * @컴포넌트: HowItWorksSection
 * @설명: 사용 절차 — 공문 표(表) 스타일. 순서·단계·내용 3열.
 *        DB(front_steps) 데이터 우선, 없으면 지니워크 기본값.
 */

import Section, { SectionHeader } from '@/components/ui/Section'

export interface DbStep {
  id: string
  icon: string | null
  title: string
  description: string | null
}

interface Props {
  steps?: DbStep[]
}

// 예비값 — DB(front_steps)가 비었을 때만 쓴다. 제목(자료를 넣고 한글 파일을 받기까지)과 맞도록
// 2026-12-09 현재 DB 공개 단계 4개를 줄여 옮겼다(설치·인증 단계로 두면 제목과 어긋난다)
const defaultSteps: DbStep[] = [
  { id: 'default-1', icon: null, title: '문서 종류 고르기', description: '38가지 중에서 지금 필요한 것을 고릅니다.' },
  { id: 'default-2', icon: null, title: '가진 자료 넣기', description: '받은 공문, 엑셀, 영수증 사진, 회의 녹음 등 가진 것을 그대로 넣습니다.' },
  { id: 'default-3', icon: null, title: '생성하고 확인하기', description: '문서 하나에 약 11초에서 1분 정도 걸립니다.' },
  { id: 'default-4', icon: null, title: '한글 파일로 저장하기', description: 'HWPX 파일이 바로 나오고, 한/글이 설치돼 있으면 PDF도 함께 만들어집니다.' },
]

/**
 * @함수명: HowItWorksSection
 * @설명: 사용 절차 표를 그립니다. 제목의 단계 수는 실제 행 수에서 만듭니다.
 * @매개변수: steps - DB 단계 목록(없으면 예비값)
 * @반환값: 절차 섹션
 */
export default function HowItWorksSection({ steps }: Props) {
  const items = steps && steps.length > 0 ? steps : defaultSteps

  return (
    <Section id="how-it-works">
      {/* 단계 수는 DB(front_steps)에서 오므로 제목의 숫자도 실제 행 수에서 만든다.
          문구에 숫자를 박아두면 관리자가 단계를 추가·삭제할 때마다 다시 어긋난다. */}
      <SectionHeader label="사용 절차" title={`자료를 넣고 한글 파일을 받기까지, ${items.length}단계`} />

      <div className="overflow-x-auto max-w-3xl mx-auto">
        <table className="w-full border-collapse text-sm sm:text-base">
          <thead>
            <tr>
              <th className="border border-ink bg-paper-shade px-3 py-2.5 text-center font-sans font-bold text-[13px] tracking-wider w-14">순서</th>
              <th className="border border-ink bg-paper-shade px-4 py-2.5 text-left font-sans font-bold text-[13px] tracking-wider w-24 sm:w-36">단계</th>
              <th className="border border-ink bg-paper-shade px-4 py-2.5 text-left font-sans font-bold text-[13px] tracking-wider">내용</th>
            </tr>
          </thead>
          <tbody>
            {items.map((step, idx) => (
              <tr key={step.id}>
                <td className="border border-ink px-3 py-3 text-center font-mono font-semibold text-ink">{idx + 1}</td>
                <td className="border border-ink px-4 py-3 font-serif font-bold text-ink sm:whitespace-nowrap">{step.title}</td>
                <td className="border border-ink px-4 py-3 text-ink-soft break-keep">{step.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  )
}
