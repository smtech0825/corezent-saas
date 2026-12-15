/**
 * @파일: lib/manual-chapters.ts
 * @설명: 웹 사용 설명서(/docs)의 장 목록 — 순서의 단일 출처(대표님 2026-12-15 : 설치 → 인증 → 기본 사용 →
 *        기능(앱 왼쪽 메뉴 순서) → 그 밖의 기능). 쪽(manual_pages.chapter)은 여기 key 중 하나를 고른다.
 *        기능 묶음 이름은 앱 왼쪽 메뉴 묶음 이름 그대로(조사 자료 5부). AI 키 넣기는 「인증」 장(대표님 승인).
 *        group : 왼쪽 목록에서 이 장 위에 붙는 구분 글(같은 group이 이어지면 처음 한 번만).
 *        클라이언트(관리자 장 고르기)도 쓰므로 비밀값을 두지 않는다.
 */

export interface ManualChapter {
  key: string
  title: string
  group?: string
}

export const MANUAL_CHAPTERS: readonly ManualChapter[] = [
  { key: 'install',  title: '설치' },
  { key: 'activate', title: '인증' },
  { key: 'basics',   title: '기본 사용' },
  { key: 'f-doc',     title: '문서 작성',      group: '기능' },
  { key: 'f-civil',   title: '민원·홍보',      group: '기능' },
  { key: 'f-finance', title: '재정·정산',      group: '기능' },
  { key: 'f-admin',   title: '인사·행정 운영', group: '기능' },
  { key: 'f-policy',  title: '정책·법제',      group: '기능' },
  { key: 'f-audit',   title: '감사·의회·평가', group: '기능' },
  { key: 'f-quick',   title: '빠른 도구',      group: '기능' },
  { key: 'f-verify',  title: '문서 검증',      group: '기능' },
  { key: 'etc',      title: '그 밖의 기능' },
] as const

/** 장 key → 장 정보 */
export function manualChapter(key: string): ManualChapter | undefined {
  return MANUAL_CHAPTERS.find((c) => c.key === key)
}

/** 장 순서 번호(모르는 장은 맨 뒤) */
export function manualChapterIndex(key: string): number {
  const i = MANUAL_CHAPTERS.findIndex((c) => c.key === key)
  return i === -1 ? MANUAL_CHAPTERS.length : i
}

/** 주소(slug) 규칙 — DB 검사(073)와 같다 */
export const MANUAL_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/
