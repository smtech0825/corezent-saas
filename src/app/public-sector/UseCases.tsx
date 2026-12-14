/**
 * @컴포넌트: UseCases
 * @설명: 기관 도입 화면 「활용 사례」 칸 — 실제 도입 사례가 생기기 전까지 쓰는 「업무별 쓰임새」 예시
 *        (2026-12-14 수정계획 2-13). 문구는 정본 prompts/지니워크_제품정보_마스터.md 3장 기능 설명에서만 가져온다.
 *        ⚠️ 실제 기관 이름·성과 수치를 넣지 않는다 — 실제 사례는 관리자 「도입 기관·사례」(front_org_cases)에서 넣고
 *        OrgCaseList로 이 예시 위에 그린다.
 */

/** 업무 하나 */
interface UseCase {
  title: string
  desc: string
  features: string
}

const USE_CASES: UseCase[] = [
  {
    title: '예산·결산',
    desc: '편성 기준을 반영한 산출내역서·요약표, 이월·불용을 반영한 결산 보고서를 만듭니다.',
    features: '예산 편성 · 결산 보고서',
  },
  {
    title: '감사·의회 대응',
    desc: '처분요구서를 넣으면 답변서·확인서·이행보고서를, 서면·구두·시정 질의별 답변서를 만듭니다.',
    features: '감사 대응 · 의회 답변',
  },
  {
    title: '민원·홍보',
    desc: '민원 원문에서 쟁점을 뽑아 답변서를 쓰고, 보도자료·SNS 등 채널별 홍보문을 만듭니다.',
    features: '민원 답변 · 보도자료',
  },
  {
    title: '출장·정산',
    desc: '복명서·여비계산서·지급결의서를 한 번에 만들고, 영수증 사진으로 업무추진비를 정산합니다.',
    features: '출장 서류 묶음 · 업무추진비 정산',
  },
]

/** 업무별 쓰임새 카드 4개 */
export default function UseCases() {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {USE_CASES.map((u) => (
        <li key={u.title} className="border border-rule bg-paper-raised rounded-card p-5">
          <p className="font-serif text-base font-bold text-ink">{u.title}</p>
          <p className="mt-2 text-base text-ink-soft leading-relaxed break-keep">{u.desc}</p>
          <p className="mt-3 text-sm text-ink-faint">쓰는 기능 · {u.features}</p>
        </li>
      ))}
    </ul>
  )
}

/** 관리자가 넣은 실제 도입 사례 한 건(front_org_cases 보임 행) */
export interface OrgCase {
  id: string
  org_name: string
  title: string
  body: string
  result: string | null
}

/** 실제 도입 사례 카드 목록 — 기관 · 업무 · 어떻게 썼나 · 달라진 점(있을 때만) */
export function OrgCaseList({ cases }: { cases: OrgCase[] }) {
  return (
    <ul className="space-y-4">
      {cases.map((c) => (
        <li key={c.id} className="border border-rule bg-paper-raised rounded-card p-5 sm:p-6">
          <p className="text-sm text-ink-soft break-keep">{c.org_name}</p>
          <p className="mt-1 font-serif text-lg font-bold text-ink break-keep">{c.title}</p>
          <p className="mt-3 text-base text-ink-soft leading-relaxed break-keep whitespace-pre-line">{c.body}</p>
          {c.result && (
            <p className="mt-3 text-base text-ink break-keep"><span className="font-semibold">달라진 점</span> · {c.result}</p>
          )}
        </li>
      ))}
    </ul>
  )
}

/** 도입 기관 이름 칩 — 홈페이지 주소가 있으면 새 창 링크(front_partners 보임 행) */
export function OrgChipList({ orgs }: { orgs: { id: string; name: string; url: string | null }[] }) {
  return (
    <ul className="flex flex-wrap justify-center gap-3">
      {orgs.map((o) => (
        <li key={o.id} className="border border-rule bg-paper-raised rounded-md text-base text-ink break-keep">
          {o.url ? (
            <a href={o.url} target="_blank" rel="noopener noreferrer" className="block px-4 py-2.5 hover:text-pen">
              {o.name} <span aria-hidden>↗</span><span className="sr-only"> (새 창)</span>
            </a>
          ) : (
            <span className="block px-4 py-2.5">{o.name}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
