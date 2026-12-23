// 지니워크 라이선스 관리 규칙 검사 — 실행: node scripts/check-license-rules.mjs
// 규칙 파일(keyRules.ts)이 깨지면 여기서 먼저 실패한다. 통과하면 마지막 줄에 '통과'가 찍힌다.
import assert from 'node:assert/strict'
import {
  pcTier, tierPcCount, isYmd, kstEndOfDayIso, kstYmd, kstDateTime, kstToday, kstMonth, addMonthsYmd, keyState,
  keyKind, kstMonthRange, isTrialMailKey,
} from '../src/app/admin/gw-keys/_lib/keyRules.ts'
import { csvCell } from '../src/lib/csv.ts'
import { maskEmail } from '../src/lib/mask.ts'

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

// 작업 기록의 이메일 — 체험 키만 가린다
assert.equal(maskEmail('abcd@korea.kr'), 'ab***@korea.kr')
assert.equal(maskEmail('ab@korea.kr'), '***@korea.kr')
assert.equal(maskEmail('abcd'), 'ab***')
assert.equal(maskEmail(''), '')
const mailKey = (license_key, source, ls_order_id = null, org = false) => isTrialMailKey({ license_key, source, ls_order_id }, org)
assert.equal(mailKey('test-abcd1234', 'tester'), true)
assert.equal(mailKey('test-abcd1234', 'tester-admin'), false)
assert.equal(mailKey('test-abcd1234', 'tester', 'order1'), false)
assert.equal(mailKey('test-abcd1234', 'tester', null, true), false)
assert.equal(mailKey('GW-AAAA-BBBB', 'manual'), false)
assert.equal(mailKey('GW-AAAA-BBBB', 'lemon_squeezy', 'order1'), false)
assert.equal(mailKey('GW-AAAA-BBBB', 'bank_transfer'), false)

// 키 구분 — 시험 키가 기관보다 먼저, 무료 체험 키(test-)는 시험 키가 아니다
assert.equal(keyKind('GW-TEST-ABCD', 'manual', true), 'test')
assert.equal(keyKind('GW-AAAA-BBBB', 'manual', true), 'org')
assert.equal(keyKind('test-abcd1234', 'tester', false), 'trial')
assert.equal(keyKind('test-abcd1234', 'tester-admin', false), 'trial')
assert.equal(keyKind('04D300F0-XXXX', 'lemon_squeezy', false), 'purchase')
assert.equal(keyKind('GW-AAAA-CCCC', 'bank_transfer', false), 'purchase')
assert.equal(keyKind('GW-AAAA-DDDD', 'manual', false), 'manual')
assert.equal(keyKind('GW-AAAA-EEEE', null, false), 'manual')

// 한국 달 범위 — 12월 다음은 이듬해 1월, 형식이 틀리면 null
assert.deepEqual(kstMonthRange('2026-12'), { from: '2026-11-30T15:00:00.000Z', to: '2026-12-31T15:00:00.000Z' })
assert.equal(kstMonthRange('2026-13'), null)
assert.equal(kstMonthRange('2026-1'), null)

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

// 기관 키 만료 — 종료일 밤 23:59:59 한국 시간. 바로잡은 발급 DB 함수(009)가 넣는 값과 대조
assert.equal(kstEndOfDayIso('2027-08-31'), '2027-08-31T14:59:59.000Z')
assert.equal(kstEndOfDayIso('2027-07-29'), '2027-07-29T14:59:59.000Z')
assert.equal(kstEndOfDayIso('2027-12-31'), '2027-12-31T14:59:59.000Z')

// CSV 칸 — 감싸기·따옴표 겹치기·수식 첫 글자 막기
assert.equal(csvCell('GW-AAAA'), '"GW-AAAA"')
assert.equal(csvCell('가, "나"'), '"가, ""나"""')
assert.equal(csvCell('=1+1'), `"'=1+1"`)
assert.equal(csvCell('@x'), `"'@x"`)

console.log('라이선스 규칙 검사 통과')
