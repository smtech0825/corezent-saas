/**
 * @파일: changelog/VersionBody.tsx
 * @설명: 업데이트 내역의 버전 한 개 몸통(내려받기 버튼·체크섬·변경 내용)과 공용 도우미.
 *        펼친 최신 판과 접힌 예전 판(<details>)이 같은 몸통을 쓴다 — 2026-12-14 수정계획 2-10에서 page.tsx에서 떼어 냄.
 *        맨 위 판은 내려받기만 보이고 변경 내용은 접어 두므로(2026-12-14 대표님 지시) 두 부분을 따로도 낸다.
 */

import ChecksumList from '@/components/common/ChecksumList'
import { PLATFORM_LABELS } from '@/lib/platforms'

export interface Changelog {
  id: string
  version: string
  release_date: string
  is_latest: boolean
  download_urls: Record<string, string>
  checksums: Record<string, string>
  content: {
    new_features:     string[]
    improvements:     string[]
    bug_fixes:        string[]
    breaking_changes: string[]
  }
}

const CONTENT_SECTIONS = [
  { key: 'new_features'     as const, label: '새로운 기능',   badge: 'text-pen bg-pen/5 border-pen/40' },
  { key: 'improvements'     as const, label: '개선 사항',     badge: 'text-violet-700 bg-violet-50 border-violet-300' },
  { key: 'bug_fixes'        as const, label: '버그 수정',     badge: 'text-emerald-700 bg-emerald-50 border-emerald-300' },
  { key: 'breaking_changes' as const, label: '주요 변경',     badge: 'text-seal bg-seal/5 border-seal/40' },
]

/**
 * @함수명: changeCount
 * @설명: 버전 한 개의 변경 항목 수(새 기능·개선·버그 수정·주요 변경 합계) — 접힌 줄의 「변경 N건」
 * @매개변수: cl - 버전
 * @반환값: 항목 수
 */
export function changeCount(cl: Changelog): number {
  return CONTENT_SECTIONS.reduce((n, { key }) => n + cl.content[key].length, 0)
}

/**
 * @함수명: formatReleaseDate
 * @설명: 출시일을 한국 시간 기준 「2026년 12월 3일」로 쓴다
 * @매개변수: iso - release_date
 * @반환값: 날짜 글자
 */
export function formatReleaseDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric',
  })
}

/**
 * @함수명: VersionDownloads
 * @설명: 버전 한 개의 내려받기 버튼·체크섬
 * @매개변수: cl - 버전
 */
export function VersionDownloads({ cl }: { cl: Changelog }) {
  const platforms = Object.entries(cl.download_urls).filter(([, url]) => url)

  return (
    <>
      {/* 다운로드 링크 */}
      {platforms.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {platforms.map(([platform, url]) => (
            <a
              key={platform}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-emerald-700 hover:text-emerald-800 border border-emerald-300 hover:border-emerald-500 px-3 py-2.5 rounded-md transition-colors min-h-[44px]"
            >
              ↓ {PLATFORM_LABELS[platform] ?? platform}
            </a>
          ))}
        </div>
      )}

      {/* 체크섬 — 등록된 값이 있을 때만 */}
      <ChecksumList checksums={cl.checksums} downloadUrls={cl.download_urls} className="mb-4" />
    </>
  )
}

/**
 * @함수명: VersionNotes
 * @설명: 버전 한 개의 변경 내용(없으면 「릴리스 노트가 없습니다」)
 * @매개변수: cl - 버전
 */
export function VersionNotes({ cl }: { cl: Changelog }) {
  const hasAnyContent = changeCount(cl) > 0

  return (
    <>
      {/* 변경 내용 */}
      {hasAnyContent && (
        <div className="bg-paper-raised border border-rule rounded-lg overflow-hidden divide-y divide-rule/60">
          {CONTENT_SECTIONS.map(({ key, label, badge }) => {
            const items = cl.content[key]
            if (items.length === 0) return null
            return (
              <div key={key} className="px-5 py-4">
                <span className={`inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full border mb-3 ${badge}`}>
                  {label}
                </span>
                <ul className="space-y-1.5">
                  {items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-ink-soft">
                      <span className="mt-1.5 w-1 h-1 rounded-full bg-ink-faint shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      )}

      {!hasAnyContent && (
        <p className="text-sm text-ink-faint italic">이 버전의 릴리스 노트가 없습니다.</p>
      )}
    </>
  )
}

/**
 * @함수명: VersionBody
 * @설명: 버전 한 개의 내려받기 버튼·체크섬·변경 내용(예전 page.tsx 카드 아랫부분 그대로)
 * @매개변수: cl - 버전
 */
export default function VersionBody({ cl }: { cl: Changelog }) {
  return (
    <>
      <VersionDownloads cl={cl} />
      <VersionNotes cl={cl} />
    </>
  )
}
