// 개인정보 처리방침 개정의 공지일·시행일 계산 확인. 실행: node scripts/check-privacy-revision.mjs (Node 22.18 이상)
import assert from 'node:assert/strict'
import { privacyRevision } from '../src/lib/privacy-revision.ts'

assert.equal(privacyRevision(null), null)
const at = (iso) => privacyRevision('2026-12-24', new Date(iso))
assert.equal(at('2026-12-24T03:00:00Z').effectiveLabel, '2027년 1월 23일')
// 한국 시각 1월 22일 밤 23:59:59까지는 지금 글, 23일 0시부터 새 글
assert.equal(at('2027-01-22T14:59:59Z').inEffect, false)
assert.equal(at('2027-01-22T15:00:00Z').inEffect, true)
console.log('방침 공지일·시행일 계산 정상')
