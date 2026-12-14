'use client'

/**
 * @컴포넌트: BulkKeyForm
 * @설명: 개인 라이선스 대량 발급 폼 — 개수·PC 수·만료·구매자 메일·결제 주기를 받아
 *        서버 기능(bulkIssueKeys)을 부르고, 만들어진 키를 복사·CSV로 내려받게 한다.
 *        키는 이 화면을 벗어나도 목록에서 다시 볼 수 있다(앱 DB에 그대로 있다).
 */

import { useRef, useState } from 'react'
import Link from 'next/link'
import CopyButton from '@/components/common/CopyButton'
import SelectField from '@/components/common/SelectField'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { csvCell } from '@/lib/csv'
import { bulkIssueKeys, type BulkKeyInput, type BulkKeyResult } from './actions'
import { pcTier, addMonthsYmd, isYmd, kstDateTime } from '../_lib/keyRules'
import { BTN_PRIMARY, BTN_SECONDARY, INPUT_CLS, LABEL_CLS, HINT_CLS, CARD_CLS, CARD_TITLE_CLS, NOTE_OK } from '../_lib/formUi'

const INITIAL: BulkKeyInput = { count: '1', pc: '1', expiryMode: 'months', expiryDate: '', months: '12', email: '', plan: '' }

export default function BulkKeyForm({ today }: { today: string }) {
  const [input, setInput] = useState<BulkKeyInput>(INITIAL)
  const [pending, setPending] = useState(false)
  const confirm = useConfirm()
  const [done, setDone] = useState<BulkKeyResult | null>(null)
  // 발급 요청 번호 — 성공할 때까지 같은 번호를 쓴다. 응답을 못 받고 다시 눌러도 서버가 같은 요청임을 알아보고
  // 두 번 만들지 않는다(new/actions.ts). 성공하면 비워서 다음 발급은 새 번호를 받는다.
  const requestId = useRef<string | null>(null)

  const set = <K extends keyof BulkKeyInput>(key: K, value: BulkKeyInput[K]) => setInput((p) => ({ ...p, [key]: value }))

  // 미리 보기 — 서버가 계산할 값과 같은 규칙(keyRules)으로 보여 준다
  const count = Number(input.count)
  const countOk = Number.isInteger(count) && count >= 1 && count <= 100
  const tier = pcTier(input.pc)
  const months = Number(input.months)
  const endYmd = input.expiryMode === 'date' ? (isYmd(input.expiryDate) ? input.expiryDate : '')
    : input.expiryMode === 'months' ? (Number.isInteger(months) && months >= 1 && months <= 120 ? addMonthsYmd(today, months) : '')
      : ''
  const expiryOk = input.expiryMode === 'none' || (endYmd !== '' && endYmd >= today)
  const ready = countOk && tier !== null && expiryOk

  /** 발급 — 확인 창을 거치고, 처리 중에는 버튼을 잠가 두 번 눌림을 막는다 */
  async function handleIssue() {
    if (pending || !ready) return
    const when = input.expiryMode === 'none' ? '기한 없음' : `${endYmd} 밤 12시까지`
    if (!(await confirm({
      title: `개인 라이선스 ${count}개를 지금 발급할까요?`,
      rows: [{ label: 'PC 수', value: `${input.pc}대` }, { label: '만료', value: when }],
      body: '앱 DB에 바로 등록됩니다.',
      action: `${count}개 발급`,
    }))) return
    setPending(true)
    const rid = (requestId.current ??= crypto.randomUUID())
    const res = await runAdminAction('개인 라이선스 발급', () => bulkIssueKeys(input, rid))
    setPending(false)
    if (res.status === 'ok' && res.created) {
      requestId.current = null
      setDone(res.created)
    }
  }

  /** CSV 내려받기 — 엑셀에서 한글이 깨지지 않게 BOM을 붙인다 */
  function downloadCsv(r: BulkKeyResult) {
    const exp = r.expiresAt ? kstDateTime(r.expiresAt) : ''
    const lines = ['license_key,tier,expires_at_kst,buyer_email', ...r.keys.map((k) => [k, r.tier, exp, input.email.trim()].map(csvCell).join(','))]
    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `geniework-keys-${today}-${r.keys.length}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (done) {
    const text = done.keys.join('\n')
    return (
      <div className="space-y-4">
        <div className={NOTE_OK}>
          <b>{done.keys.length}개를 발급했습니다.</b> PC 수 {done.tier} · 만료 {done.expiresAt ? `${kstDateTime(done.expiresAt)} (한국 시간)` : '기한 없음'}
        </div>
        <div className={CARD_CLS}>
          <h2 className={CARD_TITLE_CLS}>발급된 키</h2>
          <textarea readOnly value={text} rows={Math.min(done.keys.length, 12)} spellCheck={false}
            className="w-full font-mono text-sm bg-paper border border-rule rounded-md p-3 text-ink" />
          <div className="flex flex-wrap gap-2 mt-3">
            <CopyButton value={text} title="키 전체 복사" className={BTN_SECONDARY} labels={{ idle: '전체 복사', copied: '복사했습니다' }} iconSize={14} />
            <button type="button" onClick={() => downloadCsv(done)} className={BTN_SECONDARY}>CSV로 받기</button>
            <button type="button" onClick={() => setDone(null)} className={BTN_SECONDARY}>더 발급하기</button>
            <Link href="/admin/gw-keys" className={BTN_PRIMARY}>목록에서 보기</Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>발급 조건</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div>
            <label className={LABEL_CLS} htmlFor="bk-count">개수<span className="text-caution ml-0.5">*</span></label>
            <input id="bk-count" type="number" min={1} max={100} step={1} value={input.count}
              onChange={(e) => set('count', e.target.value)} className={INPUT_CLS} />
            <p className={HINT_CLS}>1 ~ 100</p>
          </div>
          <div>
            <label className={LABEL_CLS} htmlFor="bk-pc">PC 수<span className="text-caution ml-0.5">*</span></label>
            <input id="bk-pc" type="number" min={1} max={9999} step={1} value={input.pc}
              onChange={(e) => set('pc', e.target.value)} className={INPUT_CLS} />
            <p className={HINT_CLS}>키 하나로 쓸 수 있는 PC 대수 · 1 ~ 9,999 (tier = {tier ?? '—'})</p>
          </div>
          <div>
            <label className={LABEL_CLS} htmlFor="bk-email">구매자 메일<span className="text-ink-faint font-normal ml-1">선택</span></label>
            <input id="bk-email" type="email" value={input.email} placeholder="xxx@example.com"
              onChange={(e) => set('email', e.target.value)} className={INPUT_CLS} />
            <p className={HINT_CLS}>넣으면 만드는 키 전부에 같은 메일이 들어갑니다. 나중에 줄마다 바꿀 수 있습니다</p>
          </div>
          <div>
            <label className={LABEL_CLS} htmlFor="bk-plan">결제 주기 (plan)<span className="text-ink-faint font-normal ml-1">선택</span></label>
            <SelectField id="bk-plan" size="sm" value={input.plan} onChange={(e) => set('plan', e.target.value)}>
              <option value="">비움</option>
              <option value="monthly">monthly (월간)</option>
              <option value="yearly">yearly (연간)</option>
            </SelectField>
          </div>
        </div>
      </div>

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>만료</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={LABEL_CLS} htmlFor="bk-mode">만료 방식</label>
            <SelectField id="bk-mode" size="sm" value={input.expiryMode}
              onChange={(e) => set('expiryMode', e.target.value as BulkKeyInput['expiryMode'])}>
              <option value="months">오늘부터 N개월</option>
              <option value="date">날짜 지정</option>
              <option value="none">기한 없음</option>
            </SelectField>
          </div>
          {input.expiryMode === 'months' && (
            <div>
              <label className={LABEL_CLS} htmlFor="bk-months">개월 수</label>
              <input id="bk-months" type="number" min={1} max={120} step={1} value={input.months}
                onChange={(e) => set('months', e.target.value)} className={INPUT_CLS} />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {['1', '3', '6', '12', '24'].map((m) => (
                  <button key={m} type="button" onClick={() => set('months', m)}
                    className="text-[11px] border border-rule rounded-full px-2.5 py-0.5 text-ink-soft hover:text-ink hover:border-ink-faint transition-colors">
                    {m}개월
                  </button>
                ))}
              </div>
            </div>
          )}
          {input.expiryMode === 'date' && (
            <div>
              <label className={LABEL_CLS} htmlFor="bk-date">만료일</label>
              <input id="bk-date" type="date" min={today} value={input.expiryDate}
                onChange={(e) => set('expiryDate', e.target.value)} className={INPUT_CLS} />
            </div>
          )}
          <div className="text-sm text-ink-soft self-end">
            {input.expiryMode === 'none'
              ? '만료일 없이 계속 쓸 수 있는 키입니다.'
              : endYmd ? <><b className="text-ink">{endYmd}</b> 밤 23:59:59(한국 시간)까지 쓸 수 있습니다.</> : '날짜를 정해 주세요.'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={handleIssue} disabled={!ready || pending} className={BTN_PRIMARY}>
          {pending ? '발급하는 중…' : `${countOk ? count : ''}개 발급`}
        </button>
        {!ready && <span className="text-xs text-caution">개수·PC 수·만료를 올바르게 채워 주세요.</span>}
      </div>
    </div>
  )
}
