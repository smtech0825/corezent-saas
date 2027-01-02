/**
 * @파일: scripts/check-changelog-order.mjs
 * @설명: 업데이트 내역의 판 차례 검사 — 같은 날 나온 0.x.9와 0.x.10이 뒤집히지 않는지 본다.
 *        실행: node scripts/check-changelog-order.mjs (Node 24)
 */
import assert from 'node:assert/strict'
import { byNewestRelease } from '../src/lib/changelog-order.ts'

const order = (...rows) => rows.map(([version, release_date]) => ({ version, release_date })).sort(byNewestRelease).map((r) => r.version)

// 같은 날 : 숫자가 큰 판이 위
assert.deepEqual(order(['v0.20.9', '2027-02-01'], ['v0.20.10', '2027-02-01']), ['v0.20.10', 'v0.20.9'])
assert.deepEqual(order(['v0.9.0', '2027-02-01'], ['v0.10.0', '2027-02-01'], ['v1.0.0', '2027-02-01']), ['v1.0.0', 'v0.10.0', 'v0.9.0'])
// 날짜가 다르면 날짜가 먼저
assert.deepEqual(order(['v0.19.10', '2027-01-01'], ['v0.19.11', '2026-12-31']), ['v0.19.10', 'v0.19.11'])
console.log('판 차례 검사 통과')
