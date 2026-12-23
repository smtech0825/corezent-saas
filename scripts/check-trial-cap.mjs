// 하루 체험 상한 설정값 검사 확인. 실행: node scripts/check-trial-cap.mjs (Node 22.18 이상)
import assert from 'node:assert/strict'
import { parseTrialDailyCap, TRIAL_DAILY_CAP_DEFAULT } from '../src/lib/trial.ts'

assert.equal(TRIAL_DAILY_CAP_DEFAULT, 30)
assert.equal(parseTrialDailyCap(' 45 '), 45)
assert.equal(parseTrialDailyCap('500'), 500)
for (const bad of ['', null, undefined, '0', '501', '-3', '3.5', '30개', '9999']) assert.equal(parseTrialDailyCap(bad), null)
console.log('하루 체험 상한 검사 정상')
