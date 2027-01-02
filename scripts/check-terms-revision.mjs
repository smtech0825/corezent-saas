// 이용약관 개정의 공지 기간(30일)과 시행 시각 확인. 실행: node scripts/check-terms-revision.mjs (Node 22.18 이상)
import assert from 'node:assert/strict'
import { termsRevision, TERMS_NOTICE_ON, TERMS_EFFECTIVE_ON } from '../src/lib/terms-revision.ts'

assert.ok((Date.parse(TERMS_EFFECTIVE_ON) - Date.parse(TERMS_NOTICE_ON)) / 86_400_000 >= 30, '공지 기간이 30일보다 짧음')
assert.equal(termsRevision().effectiveLabel, '2027년 2월 10일')
// 한국 시각 2월 9일 밤 23:59:59까지는 지금 약관, 10일 0시부터 새 약관
assert.equal(termsRevision(new Date('2027-02-09T14:59:59Z')).inEffect, false)
assert.equal(termsRevision(new Date('2027-02-09T15:00:00Z')).inEffect, true)
console.log('약관 공지 기간·시행일 계산 정상')
