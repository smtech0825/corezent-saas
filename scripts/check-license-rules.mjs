// 지니워크 라이선스 관리 규칙 검사 — 실행: node scripts/check-license-rules.mjs
// 규칙 파일(keyRules.ts)이 깨지면 여기서 먼저 실패한다. 통과하면 마지막 줄에 '통과'가 찍힌다.
import assert from 'node:assert/strict'
import {
  pcTier, tierPcCount, isYmd, kstEndOfDayIso, kstYmd, kstDateTime, kstToday, kstMonth, addMonthsYmd, keyState,
  orgExpiryIso, csvCell,
} from '../src/app/admin/gw-keys/_lib/keyRules.ts'

// PC 수 ↔ tier — 앱 DB 제약(^[0-9]{1,4}pc$) 안쪽만
assert.equal(pcTier('30'), '30pc')
assert.equal(pcTier(1), '1pc')
assert.equal(pcTier('9999'), '9999pc')
for (const bad of ['0', '01', '10000', '1.5', '-3', '', 'abc', '3pc', null]) assert.equal(pcTier(bad), null, `pcTier(${bad})`)
assert.equal(tierPcCount('30pc'), 30)
assert.equal(tierPcCount('lite'), null)
assert.equal(tierPcCount(null), null)

// 날짜 — 실제로 있는 날만
assert.equal(isYmd('2027-02-28'), true)
assert.equal(isYmd('2027-02-30'), false)
assert.equal(isYmd('2027-2-3'), false)

// 한국 날짜의 그날 밤 23:59:59 = UTC 14:59:59 (기관 발급 SQL과 같은 값)
assert.equal(kstEndOfDayIso('2027-08-15'), '2027-08-15T14:59:59.000Z')
assert.equal(kstEndOfDayIso('2027-13-01'), null)
assert.equal(kstYmd('2027-08-15T14:59:59.000Z'), '2027-08-15')
assert.equal(kstYmd('2027-08-15T15:00:00.000Z'), '2027-08-16') // 한국은 이미 다음 날 0시
assert.equal(kstDateTime('2027-08-15T14:59:59.000Z'), '2027-08-15 23:59:59')
assert.equal(kstYmd(null), '')

// 오늘·이번 달 — 한국 시각 0~9시(UTC로는 전날)에도 한국 날짜가 나와야 한다
const kstEarly = new Date('2026-12-31T15:30:00.000Z') // 한국 2027-01-01 00:30
assert.equal(kstToday(kstEarly), '2027-01-01')
assert.equal(kstMonth(kstEarly), '2027-01')

// 개월 더하기 — 없는 날은 말일로
assert.equal(addMonthsYmd('2027-01-31', 1), '2027-02-28')
assert.equal(addMonthsYmd('2028-01-31', 1), '2028-02-29') // 윤년
assert.equal(addMonthsYmd('2026-12-08', 12), '2027-12-08')
assert.equal(addMonthsYmd('2026-11-30', 3), '2027-02-28')
assert.equal(addMonthsYmd('bad', 1), '')

// 상태 — 중지가 먼저, 그다음 만료, 30일 안이면 곧 만료
const now = new Date('2026-12-08T03:00:00.000Z')
assert.equal(keyState(false, '2030-01-01T00:00:00Z', now), 'stopped')
assert.equal(keyState(true, null, now), 'active')
assert.equal(keyState(true, '2026-12-08T02:59:59Z', now), 'expired')
assert.equal(keyState(true, '2026-12-20T00:00:00Z', now), 'soon')
assert.equal(keyState(true, '2027-06-01T00:00:00Z', now), 'active')

// 기관 키 만료 — 발급 DB 함수가 실제로 넣는 값(종료일 다음 날 08:59:59 UTC). 운영 DB 실측값과 대조
assert.equal(orgExpiryIso('2027-08-31'), '2027-09-01T08:59:59.000Z')
assert.equal(orgExpiryIso('2027-07-29'), '2027-07-30T08:59:59.000Z')
assert.equal(orgExpiryIso('2027-12-31'), '2028-01-01T08:59:59.000Z')
assert.equal(orgExpiryIso('bad'), null)

// CSV 칸 — 감싸기·따옴표 겹치기·수식 첫 글자 막기
assert.equal(csvCell('GW-AAAA'), '"GW-AAAA"')
assert.equal(csvCell('가, "나"'), '"가, ""나"""')
assert.equal(csvCell('=1+1'), `"'=1+1"`)
assert.equal(csvCell('@x'), `"'@x"`)

console.log('라이선스 규칙 검사 통과')
