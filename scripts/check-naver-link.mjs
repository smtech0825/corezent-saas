/**
 * @파일: scripts/check-naver-link.mjs
 * @설명: 네이버 자동 연결을 막는 규칙(lib/naver-link.ts)과 로그인 화면 안내(lib/auth-callback-error.ts) 검사.
 *        실행: node scripts/check-naver-link.mjs
 */
import assert from 'node:assert/strict'
import { decideNaver } from '../src/lib/naver-link.ts'
import { authCallbackMessage, classifyProviderError, refineReason, rememberProvider } from '../src/lib/auth-callback-error.ts'

// 처리 방법: 연결된 회원·새 가입만 통과, 겹치면 막고, 모르면 막는다
assert.equal(decideNaver('linked', false, true), 'pass')
assert.equal(decideNaver('new', false, true), 'pass')
assert.equal(decideNaver('taken', false, true), 'taken')
for (const s of ['linked', 'new', 'taken', null]) assert.equal(decideNaver(s, true, true), 'retry')
for (const s of [null, undefined, '', 'other', 1]) assert.equal(decideNaver(s, false, true), 'retry')
assert.equal(decideNaver('new', false, false), 'retry')

// Supabase가 실제로 넘기는 글 → 화면 안내
const EMAIL = 'Error getting user email from external provider'
const PROFILE = 'Error getting user profile from external provider'
const TAKEN = '이미 가입된 이메일입니다. 원래 쓰던 방법으로 로그인해 주세요.'
const show = (code, desc) => authCallbackMessage(refineReason(classifyProviderError(code, desc) ?? 'missing'))
assert.equal(show('unexpected_failure', EMAIL), TAKEN) // 적어 둔 버튼이 없을 때
assert.match(show('unexpected_failure', PROFILE), /다시 시도해 주세요/)

const box = new Map()
globalThis.sessionStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }
rememberProvider('naver')
assert.equal(show('unexpected_failure', EMAIL), TAKEN)
rememberProvider('kakao')
assert.notEqual(show('unexpected_failure', EMAIL), TAKEN) // 카카오에서 이메일을 받지 못한 경우

// 예전 판정은 그대로
assert.equal(classifyProviderError('access_denied', 'Email link is invalid or has expired'), 'verify')
assert.equal(classifyProviderError('otp_expired', ''), 'verify')
assert.equal(classifyProviderError('access_denied', ''), 'oauth')
assert.equal(classifyProviderError('server_error', 'Invalid scope: profile_image'), null)

console.log('네이버 연결 막기 검사 통과')
