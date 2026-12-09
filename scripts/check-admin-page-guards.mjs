/**
 * @파일: scripts/check-admin-page-guards.mjs
 * @설명: 관리자 화면 권한 확인 검사 — `node scripts/check-admin-page-guards.mjs`
 *        src/app/admin 아래 page.tsx 중 기본 함수가 서버에서 데이터를 읽는데,
 *        읽기 전에 `await requireAdminPage()`(또는 requireAdminOrThrow)가 없는 화면이 있으면 실패한다.
 *        admin/layout.tsx의 확인은 메뉴 이동·화면 부분 요청 때 실행되지 않으므로 화면마다 스스로 확인해야 한다
 *        (2026-12-09 일반 회원이 관리자 데이터를 받아 갈 수 있던 빈틈 수정 — lib/require-admin.ts 참고).
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../src/app/admin/', import.meta.url))
const READS = /createAdminClient\(\)|gwClient\(\)|fetchUserList\(|createClient\(\)|from\('/
const GUARD = /await (requireAdminPage|requireAdminOrThrow)\(\)/

/** 폴더 아래 page.tsx 경로를 모두 모은다 */
function pages(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return pages(p)
    return name === 'page.tsx' ? [p] : []
  })
}

/** 기본 함수 본문만 잘라 낸다(같은 파일의 서버 동작 함수는 따로 확인하므로 뺀다) */
function defaultBody(src) {
  const start = src.search(/^export default (async )?function \w+\(/m)
  if (start < 0) return ''
  const rest = src.slice(start + 1)
  const next = rest.search(/^(export |async function |function )/m)
  return next < 0 ? src.slice(start) : src.slice(start, start + 1 + next)
}

const missing = []
let checked = 0
for (const file of pages(ROOT)) {
  const body = defaultBody(readFileSync(file, 'utf8'))
  const read = body.search(READS)
  if (read < 0) continue
  checked += 1
  if (!GUARD.test(body.slice(0, read))) missing.push(relative(ROOT, file).replaceAll('\\', '/'))
}

if (missing.length) {
  console.error(`관리자 화면 권한 확인 빠짐 ${missing.length}곳 — 기본 함수 맨 앞에 await requireAdminPage()를 넣으세요:`)
  for (const m of missing) console.error(' -', m)
  process.exit(1)
}
console.log(`관리자 화면 권한 확인 통과 (데이터를 읽는 화면 ${checked}곳)`)
