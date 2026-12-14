'use client'

/**
 * @컴포넌트: KeyEditForm
 * @설명: 개인 라이선스 한 줄 수정 폼 — 구매자 메일·PC 수·만료일·사용 여부·결제 주기를 바꾸고,
 *        등록된 PC를 전부 초기화할 수 있다. 저장은 서버 기능(updateKey)이 바뀐 칸만 쓴다.
 *        기관 키·카드 구독 키는 만료일과 PC 수를 잠근다(사유를 함께 보여 준다).
 */

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import SelectField from '@/components/common/SelectField'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { updateKey, resetKeyHwids, type KeyPatch } from '../actions'
import type { TermsLock } from '../_lib/keyContext'
import { tierPcCount, kstYmd, addMonthsYmd, pcTier, isYmd } from '../_lib/keyRules'
import {
  BTN_PRIMARY, BTN_DANGER, INPUT_CLS, LABEL_CLS, HINT_CLS, CARD_CLS, CARD_TITLE_CLS, NOTE_OK, NOTE_WARN, NOTE_INFO,
} from '../_lib/formUi'

interface Props {
  row: { id: number; tier: string | null; buyer_email: string | null; expires_at: string | null; is_active: boolean; plan: string | null }
  lock: TermsLock
  /** 기관 키일 때 기관 화면 주소 */
  orgHref: string | null
  hwidCount: number
  /** 오늘(한국 날짜) */
  today: string
}

const CHIP_CLS = 'text-[11px] border border-rule rounded-full px-2.5 py-0.5 text-ink-soft hover:text-ink hover:border-ink-faint transition-colors disabled:opacity-50'

export default function KeyEditForm({ row, lock, orgHref, hwidCount, today }: Props) {
  const router = useRouter()
  const confirm = useConfirm()
  const currentPc = tierPcCount(row.tier)
  const [patch, setPatch] = useState<KeyPatch>({
    email: row.buyer_email ?? '',
    pc: currentPc !== null ? String(currentPc) : '',
    expiryMode: row.expires_at ? 'date' : 'none',
    expiryDate: kstYmd(row.expires_at),
    isActive: row.is_active,
    plan: row.plan ?? '',
  })
  const [pending, setPending] = useState<'save' | 'reset' | null>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null)

  const set = <K extends keyof KeyPatch>(key: K, value: KeyPatch[K]) => setPatch((p) => ({ ...p, [key]: value }))

  /** 만료일을 n개월 늘린다 — 이미 지난 키는 오늘부터, 남은 키는 지금 만료일부터 */
  function extend(n: number) {
    const base = patch.expiryMode === 'date' && isYmd(patch.expiryDate) && patch.expiryDate > today ? patch.expiryDate : today
    setPatch((p) => ({ ...p, expiryMode: 'date', expiryDate: addMonthsYmd(base, n) }))
  }

  /** 저장 — PC 수를 줄이거나 중지할 때는 먼저 확인받고, 서버가 돌려준 경고를 그대로 보여 준다 */
  async function handleSave() {
    if (pending) return
    const nextPc = Number(patch.pc)
    // 확인할 것을 한 창에 모은다(예전엔 브라우저 창이 연달아 떴다)
    const notes: string[] = []
    // PC 수를 줄여도 이미 등록된 PC는 계속 인증된다 — 모르고 줄이는 일이 없게 먼저 알린다
    if (!lock && currentPc !== null && pcTier(patch.pc) && nextPc < currentPc && hwidCount > nextPc) {
      notes.push(`PC 수를 ${currentPc}대 → ${nextPc}대로 줄입니다. 지금 ${hwidCount}대가 등록돼 있고, 이미 등록된 PC는 줄인 뒤에도 계속 쓸 수 있습니다. 실제로 줄이려면 저장한 뒤 [등록 PC 전체 초기화]를 눌러 주세요.`)
    }
    const stopping = row.is_active && !patch.isActive
    if (stopping) notes.push('이 키를 중지합니다. 중지하면 앱에서 이 키로 인증할 수 없습니다(다시 사용으로 되돌릴 수 있습니다).')
    if (notes.length > 0 && !(await confirm({
      title: '이대로 저장할까요?',
      rows: [{ label: '구매자', value: row.buyer_email ?? '—' }],
      list: notes,
      action: stopping ? '중지하고 저장' : '저장',
      danger: stopping,
    }))) return

    setPending('save')
    setNote(null)
    const res = await runAdminAction('라이선스 수정', () => updateKey(row.id, patch))
    setPending(null)
    if (res.status !== 'ok') return
    const { changed = [], warnings = [] } = res.created ?? {}
    if (warnings.length > 0) setNote({ kind: 'warn', text: warnings.join(' ') })
    else setNote({ kind: 'ok', text: changed.length > 0 ? `저장했습니다 (바뀐 칸: ${changed.join(', ')}).` : '바뀐 값이 없어 그대로 두었습니다.' })
    router.refresh()
  }

  /** 등록 PC 전체 초기화 — 되돌릴 수 없어 확인을 거친다 */
  async function handleReset() {
    if (pending) return
    if (!(await confirm({
      title: `등록된 PC ${hwidCount}대를 전부 지울까요?`,
      rows: [{ label: '구매자', value: row.buyer_email ?? '—' }],
      body: '지운 뒤에는 각 PC에서 다시 인증해야 합니다. 고객의 초기화 횟수는 쓰지 않습니다.',
      action: '등록 PC 전부 지우기',
      danger: true,
    }))) return
    setPending('reset')
    setNote(null)
    const res = await runAdminAction('등록 PC 초기화', () => resetKeyHwids(row.id))
    setPending(null)
    if (res.status !== 'ok') return
    setNote({ kind: 'ok', text: `등록 PC ${res.created?.removed ?? 0}대를 지웠습니다.` })
    router.refresh()
  }

  return (
    <div className={CARD_CLS}>
      <h2 className={CARD_TITLE_CLS}>수정</h2>

      {lock === 'org' && (
        <div className={`${NOTE_INFO} mb-4`}>
          기관 키라 <b className="text-ink">PC 수·만료일·구매자 메일은 기관 화면에서</b> 바꿉니다(계약 PC 수·종료일·담당자 메일과 함께 맞춰집니다).{' '}
          {orgHref && <Link href={orgHref} className="text-pen hover:underline">기관 라이선스 수정으로 →</Link>}
        </div>
      )}
      {lock === 'sub' && (
        <div className={`${NOTE_INFO} mb-4`}>
          카드 구독에 연결된 키(또는 결제사 주문 번호는 있는데 사이트 주문을 찾지 못한 키)라 <b className="text-ink">PC 수와 만료일은 잠겨 있습니다</b>. 결제사가 갱신할 때마다 이 값을 덮어쓰기 때문입니다.
          기간을 더 드려야 하면 새 키를 하나 발급해 주세요. 중지·다시 사용은 여기서 할 수 있습니다.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div>
          <label className={LABEL_CLS} htmlFor="ke-email">구매자 메일 (buyer_email)</label>
          <input id="ke-email" type="email" value={patch.email} onChange={(e) => set('email', e.target.value)}
            placeholder="비워 둘 수 있습니다" disabled={lock === 'org'} className={INPUT_CLS} />
          {lock === 'org' && <p className={HINT_CLS}>기관 화면의 담당자 메일을 따릅니다</p>}
        </div>

        <div>
          <label className={LABEL_CLS} htmlFor="ke-pc">PC 수 (tier)</label>
          <input id="ke-pc" type="number" min={1} max={9999} step={1} value={patch.pc} disabled={lock !== null}
            onChange={(e) => set('pc', e.target.value)} className={INPUT_CLS} />
          <p className={HINT_CLS}>1 ~ 9,999 · 저장 값 {pcTier(patch.pc) ?? '—'}</p>
        </div>

        <div>
          <label className={LABEL_CLS} htmlFor="ke-date">만료일 (expires_at)</label>
          <input id="ke-date" type="date" value={patch.expiryMode === 'date' ? patch.expiryDate : ''} disabled={lock !== null}
            onChange={(e) => setPatch((p) => ({ ...p, expiryMode: e.target.value ? 'date' : 'none', expiryDate: e.target.value }))}
            className={INPUT_CLS} />
          <p className={HINT_CLS}>
            {patch.expiryMode === 'none' ? '기한 없음' : '고른 날 밤 23:59:59(한국 시간)까지'}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button type="button" disabled={lock !== null} onClick={() => extend(1)} className={CHIP_CLS}>+1개월</button>
            <button type="button" disabled={lock !== null} onClick={() => extend(12)} className={CHIP_CLS}>+1년</button>
            <button type="button" disabled={lock !== null} onClick={() => setPatch((p) => ({ ...p, expiryMode: 'none', expiryDate: '' }))} className={CHIP_CLS}>기한 없음</button>
          </div>
        </div>

        <div>
          <label className={LABEL_CLS} htmlFor="ke-plan">결제 주기 (plan)</label>
          <SelectField id="ke-plan" size="sm" value={patch.plan} onChange={(e) => set('plan', e.target.value)}>
            <option value="">비움</option>
            <option value="monthly">monthly (월간)</option>
            <option value="yearly">yearly (연간)</option>
          </SelectField>
        </div>

        <div>
          <label className={LABEL_CLS} htmlFor="ke-active">사용 여부 (is_active)</label>
          <SelectField id="ke-active" size="sm" value={patch.isActive ? 'true' : 'false'} onChange={(e) => set('isActive', e.target.value === 'true')}>
            <option value="true">사용</option>
            <option value="false">중지</option>
          </SelectField>
          <p className={HINT_CLS}>중지하면 앱 인증이 막힙니다. 등록된 PC는 지워지지 않습니다</p>
        </div>
      </div>

      {note && <div className={`${note.kind === 'ok' ? NOTE_OK : NOTE_WARN} mt-4`}>{note.text}</div>}

      <div className="flex flex-wrap items-center gap-3 mt-5">
        <button type="button" onClick={handleSave} disabled={pending !== null} className={BTN_PRIMARY}>
          {pending === 'save' ? '저장하는 중…' : '저장'}
        </button>
        <button type="button" onClick={handleReset} disabled={pending !== null || hwidCount === 0} className={BTN_DANGER}>
          {pending === 'reset' ? '지우는 중…' : `등록 PC 전체 초기화 (${hwidCount}대)`}
        </button>
      </div>
    </div>
  )
}
