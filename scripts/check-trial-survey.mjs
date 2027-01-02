// 무료 체험 설문 검사 규칙 확인. 실행: node scripts/check-trial-survey.mjs (Node 22.18 이상)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateSurvey, OTHER, PC_ENV_MAC, SEEN_SOURCES } from '../src/lib/trial-survey.ts'

const good = {
  orgName: ' 시험기관 ', orgType: '중앙부처', orgTypeOther: '버릴 값', department: '시험과', applicantName: '시험',
  docTypes: ['회의록', '없는 선택지'], docOther: '', hardestTask: '', pcCount: '1대(개인)', pcEnv: '잘 모름',
  feedbackAgreed: true, source: '유튜브', privacyAgreed: true, optionalAgreed: true,
}
const bad = (over) => Object.keys(validateSurvey({ ...good, ...over }, true).errors)

const ok = validateSurvey(good, true)
assert.deepEqual(ok.errors, {})
assert.equal(ok.value.orgName, '시험기관')
assert.equal(ok.value.orgTypeOther, '')
assert.deepEqual(ok.value.docTypes, ['회의록'])
assert.deepEqual(bad({ pcEnv: PC_ENV_MAC }), ['pcEnv'])
assert.deepEqual(bad({ feedbackAgreed: false }), ['feedbackAgreed'])
assert.deepEqual(bad({ privacyAgreed: 'true' }), ['privacyAgreed'])
assert.deepEqual(bad({ orgType: OTHER, orgTypeOther: ' ' }), ['orgTypeOther'])
// 선택 문항은 비워도 되고, 선택 동의가 없으면(참이 아닌 값 포함) 답이 남지 않는다
assert.deepEqual(bad({ department: '', docTypes: [], pcCount: '' }), [])
assert.deepEqual(bad({ docTypes: [OTHER] }), [])
assert.deepEqual(bad({ pcCount: '없는 선택지' }), ['pcCount'])
for (const optionalAgreed of [false, undefined, 'true']) {
  const { value, errors } = validateSurvey({ ...good, docTypes: [OTHER], docOther: '직접', hardestTask: '업무', optionalAgreed }, true)
  assert.deepEqual(errors, {})
  assert.deepEqual([value.department, value.docTypes, value.docOther, value.hardestTask, value.pcCount, value.optionalAgreed], ['', [], '', '', '', false])
}
assert.deepEqual(bad({ orgName: 'ㄱ'.repeat(101) }), ['orgName'])
// 본 곳 : 처음 낼 때는 8개 가운데 하나여야 하고, 고쳐 낼 때는 묻지 않고 온 값도 버린다
for (const source of ['', undefined, '없는 곳', ['유튜브'], '유튜브,블로그']) {
  assert.deepEqual(bad({ source }), ['source'])
  assert.deepEqual(validateSurvey({ ...good, source }, false).errors, {})
}
for (const source of SEEN_SOURCES) assert.equal(validateSurvey({ ...good, source }, true).value.source, source)
assert.equal(validateSurvey(good, false).value.source, '')
// 보기와 DB의 줄 이름이 같다
const sql = readFileSync(new URL('../supabase/migrations/080_trial_source_counts.sql', import.meta.url), 'utf8')
assert.deepEqual([...sql.split('(source) VALUES')[1].split(';')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]), [...SEEN_SOURCES])
assert.equal(Object.keys(validateSurvey(null, true).errors).length, 7)
console.log('설문 검사 규칙 정상')
