// 무료 체험 설문 검사 규칙 확인. 실행: node scripts/check-trial-survey.mjs (Node 22.18 이상)
import assert from 'node:assert/strict'
import { validateSurvey, OTHER, PC_ENV_MAC } from '../src/lib/trial-survey.ts'

const good = {
  orgName: ' 시험기관 ', orgType: '중앙부처', orgTypeOther: '버릴 값', department: '시험과', applicantName: '시험',
  docTypes: ['회의록', '없는 선택지'], docOther: '', hardestTask: '', pcCount: '1대(개인)', pcEnv: '잘 모름',
  feedbackAgreed: true, privacyAgreed: true,
}
const bad = (over) => Object.keys(validateSurvey({ ...good, ...over }).errors)

const ok = validateSurvey(good)
assert.deepEqual(ok.errors, {})
assert.equal(ok.value.orgName, '시험기관')
assert.equal(ok.value.orgTypeOther, '')
assert.deepEqual(ok.value.docTypes, ['회의록'])
assert.deepEqual(bad({ pcEnv: PC_ENV_MAC }), ['pcEnv'])
assert.deepEqual(bad({ feedbackAgreed: false }), ['feedbackAgreed'])
assert.deepEqual(bad({ privacyAgreed: 'true' }), ['privacyAgreed'])
assert.deepEqual(bad({ orgType: OTHER, orgTypeOther: ' ' }), ['orgTypeOther'])
assert.deepEqual(bad({ docTypes: [OTHER] }), ['docOther'])
assert.deepEqual(bad({ orgName: 'ㄱ'.repeat(101) }), ['orgName'])
assert.equal(Object.keys(validateSurvey(null).errors).length, 9)
console.log('설문 검사 규칙 정상')
