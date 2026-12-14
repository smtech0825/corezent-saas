/**
 * @파일: scripts/check-admin-confirm.mjs
 * @설명: 관리자 확인창 검사 — `node scripts/check-admin-confirm.mjs` (2026-12-14 수정계획 5-8)
 *        1) 관리자 화면에 브라우저 기본 확인창 confirm()이 새로 생기면 실패(아직 안 바꾼 곳은 아래 목록만 허용).
 *        2) 공용 확인창의 실수 방지 장치가 빠지면 실패 — Esc·바깥 클릭·그만두기는 「아니오」, 처음 초점은 그만두기.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const DIRS = ['app/admin', 'components/admin']

// 2단계(콘텐츠 삭제)에서 바꿀 곳 + 위험 동작이 아닌 편집기 질문. 바꾸면 여기서도 지운다.
const ALLOWED = new Set([
  'app/admin/content/about/AboutManager.tsx',
  'app/admin/content/faq/FaqManager.tsx',
  'app/admin/content/features/FeaturesManager.tsx',
  'app/admin/content/how-it-works/StepsManager.tsx',
  'app/admin/content/partners/CasesManager.tsx',
  'app/admin/content/partners/PartnersManager.tsx',
  'app/admin/content/testimonials/TestimonialsManager.tsx',
  'app/admin/products/ChangelogSection.tsx',
  'components/admin/RichTextEditor.tsx',
])

/** 폴더 아래 .tsx/.ts 파일을 모두 모은다 */
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return files(p)
    return /\.(tsx?|jsx?)$/.test(name) ? [p] : []
  })
}

const problems = []

// 1) 기본 확인창 — window.confirm( 이거나, await 없이 부른 confirm( (공용 확인창은 늘 await confirm(...))
const NATIVE = /window\.confirm\(|(?<![\w.]|await )confirm\(/
for (const d of DIRS) {
  for (const f of files(join(SRC, d))) {
    const rel = relative(SRC, f).replaceAll('\\', '/')
    if (ALLOWED.has(rel) || rel.endsWith('ConfirmDialog.tsx')) continue
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (NATIVE.test(line) && !line.trim().startsWith('//') && !line.trim().startsWith('*')) {
        problems.push(`${rel}:${i + 1} 브라우저 기본 확인창 — useConfirm()으로 바꿔 주세요`)
      }
    })
  }
}

// 2) 공용 확인창 실수 방지 장치
const dlg = readFileSync(join(SRC, 'components/admin/ConfirmDialog.tsx'), 'utf8')
const MUST = [
  [/e\.key === 'Escape'[^\n]*cancel\(\)/, 'Esc를 누르면 그만두기(cancel)'],
  [/bg-ink\/30[^\n]*onClick=\{cancel\}/, '바깥(배경) 클릭은 그만두기(cancel)'],
  [/const cancel = useCallback\(\(\) => \{ if \(!busyRef\.current\) finish\(false\) \}/, '그만두기는 false로 끝냄'],
  [/cancelRef\.current\?\.focus\(\)/, '창이 열리면 그만두기에 먼저 초점'],
  [/ref=\{cancelRef\}[\s\S]{0,80}onClick=\{cancel\}/, '그만두기 버튼은 cancel'],
]
for (const [re, what] of MUST) if (!re.test(dlg)) problems.push(`ConfirmDialog.tsx — 빠짐: ${what}`)

if (problems.length) {
  console.error('관리자 확인창 검사 실패:\n' + problems.map((p) => '  - ' + p).join('\n'))
  process.exit(1)
}
console.log(`관리자 확인창 검사 통과 (기본 확인창 남은 곳 ${ALLOWED.size}곳은 2단계 대상·편집기 질문)`)
