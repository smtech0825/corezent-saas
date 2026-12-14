'use client'

/**
 * @컴포넌트: BulkOrgForm
 * @설명: 기관 라이선스 여러 곳 발급 폼 — 공통 계약·크레딧 조건과 기관명 목록(한 줄에 하나)을 받아
 *        서버 기능(bulkIssueOrgs)을 부른다. 검증·검산은 기관 발급 정본(validateInput·calcPreview) 그대로.
 *        중간에 멈추면 남은 기관명을 입력칸에 되돌려 놓아, 고친 뒤 이어서 발급할 수 있다.
 */

import { useState } from 'react'
import Link from 'next/link'
import CopyButton from '@/components/common/CopyButton'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { type OrgLicenseInput, validateInput, calcPreview, won } from '@/app/admin/org-license/_lib/orgLicenseSql'
import { DEFAULT_INPUT } from '@/app/admin/org-license/_lib/orgLicenseFields'
import {
  BTN_PRIMARY, BTN_SECONDARY, INPUT_CLS, LABEL_CLS, HINT_CLS, CARD_CLS, CARD_TITLE_CLS, NOTE_OK, NOTE_WARN,
} from '@/app/admin/gw-keys/_lib/formUi'
import { csvCell } from '@/lib/csv'
import { kstDateTime, kstEndOfDayIso } from '@/app/admin/gw-keys/_lib/keyRules'
import OrgFieldGrid from '../_components/OrgFieldGrid'
import { bulkIssueOrgs, type BulkOrgResult } from '../actions'

/** 여러 곳 발급에서는 받지 않는 칸 — 키는 서버가 만들고, 나머지는 기관마다 달라 발급 뒤에 넣는다 */
const HIDDEN = [
  'license_key', 'org_name', 'biz_reg_no', 'contract_doc_no', 'contact_name', 'contact_phone', 'contact_email',
  'ai_workspace_id', 'workspace_limit_usd',
] as const
const MAX = 100

export default function BulkOrgForm() {
  const [input, setInput] = useState<OrgLicenseInput>(DEFAULT_INPUT)
  const [namesText, setNamesText] = useState('')
  const [pending, setPending] = useState(false)
  const confirm = useConfirm()
  const [results, setResults] = useState<BulkOrgResult['issued']>([])
  const [stopped, setStopped] = useState<string | null>(null)
  const [unsure, setUnsure] = useState<string | null>(null)

  const names = namesText.split('\n').map((s) => s.trim()).filter(Boolean)
  const duplicated = new Set(names).size !== names.length
  const namesOk = names.length >= 1 && names.length <= MAX && !duplicated && names.every((s) => s.length <= 100)

  // 숨긴 칸에 대한 표식은 빼고 본다(키·기관명은 서버가 채운다)
  const marks = validateInput({ ...input, license_key: 'GW-ORG-PREVIEW', org_name: '미리 보기' })
    .filter((m) => !(HIDDEN as readonly string[]).includes(m.field))
  const hasErr = marks.some((m) => m.kind === 'err')
  const pv = calcPreview(input)
  // 키 만료 — 발급 함수가 넣는 값과 같다(종료일 밤 23:59:59 한국 시간)
  const expIso = kstEndOfDayIso(input.contract_end.trim())
  const ready = namesOk && !hasErr

  /** 발급 — 확인 창을 거치고, 처리 중에는 버튼을 잠근다 */
  async function handleIssue() {
    if (pending || !ready) return
    if (!(await confirm({
      title: `기관 ${names.length}곳에 라이선스를 지금 발급할까요?`,
      rows: [
        { label: 'PC 수', value: `${input.pc_count}대` },
        { label: '계약', value: `${input.contract_start} ~ ${input.contract_end}` },
        { label: '월 한도', value: `${won(pv.limit)} (기관당)` },
      ],
      body: '앱 DB에 바로 등록됩니다.',
      action: `${names.length}곳 발급`,
    }))) return
    setPending(true)
    const res = await runAdminAction('기관 라이선스 발급', () => bulkIssueOrgs(input, names))
    setPending(false)
    if (res.status !== 'ok' || !res.created) return
    setResults((prev) => [...prev, ...res.created!.issued])
    setStopped(res.created.stoppedAt)
    setUnsure(res.created.unsure)
    // 남은 기관명만 입력칸에 남긴다(전부 됐으면 비운다) — 같은 기관을 두 번 발급하지 않게
    setNamesText(res.created.remaining.join('\n'))
  }

  /** CSV 내려받기 — 엑셀에서 한글이 깨지지 않게 BOM을 붙이고, 칸마다 감싼다(csvCell) */
  function downloadCsv() {
    const lines = ['org_name,license_key', ...results.map((r) => `${csvCell(r.orgName)},${csvCell(r.key)}`)]
    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `geniework-org-keys-${results.length}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      {results.length > 0 && (
        <div className={CARD_CLS}>
          <h2 className={CARD_TITLE_CLS}>발급된 기관 · {results.length}곳</h2>
          <div className={`${NOTE_OK} mb-3`}>발급한 키는 기관 라이선스 목록에서 언제든 다시 볼 수 있습니다.</div>
          {stopped && (
            <div className={`${NOTE_WARN} mb-3`}>
              「{stopped}」에서 멈췄습니다. 그 앞까지는 발급됐고, 남은 기관명은 아래 입력칸에 그대로 두었습니다. 입력값을 확인한 뒤 다시 [발급]을 눌러 이어서 진행해 주세요.
            </div>
          )}
          {unsure && (
            <div className={`${NOTE_WARN} mb-3`}>
              「{unsure}」는 발급됐는지 확인하지 못했습니다. 기관 라이선스 목록에서 이 이름을 먼저 찾아보고, 없을 때만 아래 입력칸에 다시 넣어 주세요. 그 뒤의 기관명은 입력칸에 그대로 두었습니다.
            </div>
          )}
          <div className="overflow-x-auto max-h-80 overflow-y-auto border border-rule rounded-md">
            <table className="w-full text-sm">
              <tbody>
                {results.map((r) => (
                  <tr key={r.key} className="border-b border-rule last:border-0">
                    <td className="px-3 py-1.5 text-ink">{r.orgName}</td>
                    <td className="px-3 py-1.5 font-mono text-xs text-ink-soft whitespace-nowrap">{r.key}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            <CopyButton value={results.map((r) => `${r.orgName}\t${r.key}`).join('\n')} title="기관명과 키 전체 복사"
              className={BTN_SECONDARY} labels={{ idle: '전체 복사', copied: '복사했습니다' }} iconSize={14} />
            <button type="button" onClick={downloadCsv} className={BTN_SECONDARY}>CSV로 받기</button>
            <Link href="/admin/gw-orgs" className={BTN_PRIMARY}>목록에서 보기</Link>
          </div>
        </div>
      )}

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>발급할 기관</h2>
        <label className={LABEL_CLS} htmlFor="bo-names">기관명 — 한 줄에 하나<span className="text-caution ml-0.5">*</span></label>
        <textarea id="bo-names" rows={8} value={namesText} onChange={(e) => setNamesText(e.target.value)}
          placeholder={'○○시청\n△△군청\n□□구청'} className={INPUT_CLS} />
        <p className={`${HINT_CLS} ${names.length > MAX || duplicated ? 'text-caution font-semibold' : ''}`}>
          {names.length}곳 · 1 ~ {MAX}곳까지{duplicated ? ' · 같은 기관명이 두 번 들어 있습니다' : ''}
        </p>
      </div>

      <OrgFieldGrid input={input} onChange={(key, value) => setInput((p) => ({ ...p, [key]: value }))}
        marks={marks} hide={HIDDEN} idPrefix="bo"
        notes={{ contract_end: '키는 종료일 밤 23:59:59(한국 시간)까지 쓸 수 있습니다.' }} />

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>검산 (기관 한 곳 기준)</h2>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div><dt className="text-xs text-ink-faint">이번 달 한도</dt><dd className="text-ink font-semibold">{won(pv.limit)}</dd></div>
          <div><dt className="text-xs text-ink-faint">1인당 이번 달 몫</dt><dd className="text-ink font-semibold">{won(pv.per)}</dd></div>
          <div><dt className="text-xs text-ink-faint">등록될 대수 (tier)</dt><dd className="text-ink font-semibold">{pv.tier || '—'}</dd></div>
          <div><dt className="text-xs text-ink-faint">키 만료 (한국 시간)</dt><dd className="text-ink font-semibold">{expIso ? kstDateTime(expIso) : '—'}</dd></div>
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={handleIssue} disabled={!ready || pending} className={BTN_PRIMARY}>
          {pending ? '발급하는 중…' : `${names.length > 0 ? `${names.length}곳 ` : ''}발급`}
        </button>
        {!ready && <span className="text-xs text-caution">{hasErr ? '붉게 표시된 칸을 먼저 고쳐 주세요.' : '기관명을 1~100줄 넣어 주세요.'}</span>}
      </div>
    </div>
  )
}
