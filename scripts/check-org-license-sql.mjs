// 기관 발급 SQL 대조 검사 — 실행: node scripts/check-org-license-sql.mjs [결과를 적을 파일]
// 대표님의 발급 HTML(정본) 안의 스크립트를 고치지 않고 그대로 돌려서 나온 SQL 세 벌(등록·확인·충전)이
// 사이트 이식본(orgLicenseSql.ts)이 만든 SQL과 글자 하나까지 같은지 본다. 다르면 여기서 실패한다.
// 정본 HTML은 저장소에 올리지 않는 파일이라(이 PC에만 있음) 없으면 건너뛴다.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import {
  validateInput, calcPreview, buildRegisterSql, buildCheckSql, buildTopupSql,
} from '../src/app/admin/org-license/_lib/orgLicenseSql.ts'

const HTML_FILES = ['prompts/기관라이선스_발급_DB.html', 'docs/기관라이선스_발급_DB.html']
// 등록 SQL의 만료 줄 — 종료일 밤 23:59:59 한국 시간(DB 세션 시간대와 무관). 발급 함수(009)와 같은 식
const EXPIRY_LINE = "    ((contract_end + 1)::timestamp AT TIME ZONE 'Asia/Seoul') - INTERVAL '1 second',"

const CASES = [
  { // 다 채운 경우
    license_key: 'GW-ORG-2026-1234', org_name: '○○시청', biz_reg_no: '123-45-67890', contact_name: '홍길동',
    contact_phone: '02-123-4567', contact_email: 'a@example.go.kr', contract_doc_no: '계약-2026-001', pc_count: '30',
    contract_start: '2026-09-01', contract_end: '2027-08-31', base_package_krw: '3000000', extra_package_krw: '1200000',
    extra_months_left: '6', credit_start_month: '2026-09', ai_workspace_id: 'wrkspc_abc', workspace_limit_usd: '250.5',
    fx_krw_per_usd: '1400', issuer_note: '시험',
  },
  { // 골라 넣는 칸을 전부 비운 경우
    license_key: 'GW-ORG-2026-0001', org_name: '△△군청', biz_reg_no: '', contact_name: '', contact_phone: '',
    contact_email: '', contract_doc_no: '', pc_count: '1', contract_start: '2026-12-08', contract_end: '2027-12-07',
    base_package_krw: '1000000', extra_package_krw: '0', extra_months_left: '0', credit_start_month: '2026-12',
    ai_workspace_id: '', workspace_limit_usd: '', fx_krw_per_usd: '1385.5', issuer_note: '',
  },
  { // 따옴표·앞뒤 공백·나눗셈 나머지가 있는 경우
    license_key: "  GW-ORG-'Q'-9999 ", org_name: " 테스트 '기관' ", biz_reg_no: '', contact_name: "O'Brien",
    contact_phone: '', contact_email: 'b@example.com', contract_doc_no: '', pc_count: '7', contract_start: '2027-01-31',
    contract_end: '2028-02-29', base_package_krw: '10000000', extra_package_krw: '1000000', extra_months_left: '7',
    credit_start_month: '2027-01', ai_workspace_id: '', workspace_limit_usd: '0', fx_krw_per_usd: '1400',
    issuer_note: "비고 'x'",
  },
]

/** 정본 HTML의 스크립트를 가짜 화면 위에서 그대로 돌려, 화면에 채워지는 SQL 세 벌을 읽어 온다 */
function runOriginal(html, input) {
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'))
  const els = {}
  const el = (id) => (els[id] ??= { value: '', textContent: '', style: {}, className: '', innerHTML: '' })
  const document = {
    // 안내 표시용 상자(f_…)는 없는 것으로 둔다 — 원본이 없으면 건너뛰게 돼 있다
    getElementById: (id) => (id.startsWith('f_') ? null : el(id)),
    addEventListener() {},
  }
  const localStorage = { getItem: () => JSON.stringify(input), setItem() {} }
  vm.runInNewContext(script, { document, localStorage, window: {}, navigator: {}, setTimeout })
  return [els.sql.value, els.sqlCheck.value, els.sqlTop.value]
}

/** 이식본으로 같은 세 벌을 만든다 */
function runPort(input) {
  assert.equal(validateInput(input).filter((m) => m.kind === 'err').length, 0, '시험 입력에 오류가 있습니다')
  const pv = calcPreview(input)
  return [buildRegisterSql(input, pv.limit, pv.per), buildCheckSql(input), buildTopupSql(input)]
}

const found = HTML_FILES.filter((f) => existsSync(f))
if (found.length === 0) {
  console.log('정본 HTML이 이 PC에 없어 대조를 건너뜁니다.')
  process.exit(0)
}

let dump = ''
for (const file of found) {
  const html = readFileSync(file, 'utf8')
  CASES.forEach((input, i) => {
    const original = runOriginal(html, input)
    const port = runPort(input)
    for (let k = 0; k < 3; k++) assert.equal(port[k], original[k], `${file} · 경우 ${i + 1} · SQL ${k + 1}번이 다릅니다`)
    dump += original.join('\n-----\n') + '\n=====\n'
    // 만료 줄은 등록 SQL에 딱 한 번, 바로잡은 식으로 들어 있어야 한다
    const lines = original[0].split('\n').filter((l) => l.includes('AT TIME ZONE') && l.includes('contract_end'))
    assert.deepEqual(lines, [EXPIRY_LINE], `${file} · 경우 ${i + 1} · 만료 줄이 바로잡은 식이 아닙니다`)
  })
}
if (process.argv[2]) writeFileSync(process.argv[2], dump)
console.log(`기관 발급 SQL 대조 통과 — 정본 ${found.length}개 × 3경우 × SQL 3벌`)
