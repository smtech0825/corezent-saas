// 체험 관문 규칙 확인(이메일 확인 증거 · 단계 순서). 실행: node scripts/check-trial-gate.mjs (Node 22.18 이상)
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// 'server-only'는 Next 안에서만 풀리는 표시라 여기서는 빈 파일로 바꿔 읽는다
registerHooks({
  resolve: (name, ctx, next) => (name === 'server-only' ? { url: 'data:text/javascript,', shortCircuit: true } : next(name, ctx)),
})
const { checkTrialGate, confirmedEmailOf } = await import('../src/lib/trial-gate.ts')

const MAIL = 'a@example.com'
const user = (provider, verified = true, email = MAIL) => ({
  id: 'u', email: MAIL, email_confirmed_at: '2026-01-01',
  identities: [{ provider, identity_data: { email, email_verified: verified } }],
})
// 네이버는 「확인됨」으로 적혀 있어도 증거로 치지 않는다
assert.equal(confirmedEmailOf(user('custom:naver'), null), null)
assert.equal(confirmedEmailOf(user('naver'), null), null)
for (const p of ['email', 'google', 'kakao', 'github']) assert.equal(confirmedEmailOf(user(p), null), MAIL)
assert.equal(confirmedEmailOf(user('email', false), null), null)
assert.equal(confirmedEmailOf(user('google', true, 'b@example.com'), null), null)
// 네이버 + 같은 메일의 구글이 연결돼 있으면 구글이 증거다
assert.equal(confirmedEmailOf({ ...user('custom:naver'), identities: [...user('custom:naver').identities, ...user('google').identities] }, null), MAIL)

const app = { email_verified_at: '2026-01-02', verified_email: 'c@example.com', submitted_at: '2026-01-03' }
assert.deepEqual(checkTrialGate(user('custom:naver'), null), { ok: false, missing: 'email' })
assert.deepEqual(checkTrialGate(user('google'), null), { ok: false, missing: 'survey' })
assert.deepEqual(checkTrialGate(user('custom:naver'), { ...app, submitted_at: null }), { ok: false, missing: 'survey' })
assert.deepEqual(checkTrialGate(user('custom:naver'), app), { ok: true, email: 'c@example.com' })
console.log('체험 관문 규칙 정상')
