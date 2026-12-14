'use client'

/**
 * @컴포넌트: OrgEditForm
 * @설명: 기관 라이선스 한 줄 수정 폼 — 기관 정보·계약·크레딧의 모든 칸과 상태를 바꾼다.
 *        칸·문구·검증·검산은 기관 발급 화면과 같은 정본을 쓴다(OrgFieldGrid·validateInput·calcPreview).
 *        추가 패키지 총액·남은 개월을 손대면 "충전"으로 저장된다(기준 달이 이번 달로 바뀐다).
 *        저장은 서버 기능(updateOrg)이 바뀐 칸만 쓰고, 키의 PC 수·만료·메일을 계약 값에 맞춘다.
 *        키 값이 바뀌는 저장은 무엇이 어떻게 바뀌는지 먼저 보여 주고 확인받는다.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import SelectField from '@/components/common/SelectField'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { type OrgLicenseInput, validateInput, calcPreview, won } from '@/app/admin/org-license/_lib/orgLicenseSql'
import { kstDateTime, kstEndOfDayIso } from '@/app/admin/gw-keys/_lib/keyRules'
import { BTN_PRIMARY, LABEL_CLS, HINT_CLS, CARD_CLS, CARD_TITLE_CLS, NOTE_OK, NOTE_INFO } from '@/app/admin/gw-keys/_lib/formUi'
import OrgFieldGrid from '../_components/OrgFieldGrid'
import { ORG_STATUS_OPTIONS } from '../_lib/orgRow'
import { updateOrg } from '../actions'

interface Props {
  /** 키의 행 번호(license_keys.id) */
  id: number
  /** 지금 저장된 값(남은 개월은 지금 기준으로 환산한 값) */
  initial: OrgLicenseInput
  initialStatus: string
  /** 표에 저장된 남은 개월·기준 달 — 안내문에만 쓴다 */
  storedLeft: number
  storedBaseMonth: string | null
  /** 키(license_keys)에 지금 들어 있는 값 — 저장하면 무엇이 바뀌는지 보여 주는 데 쓴다 */
  keyNow: { tier: string | null; expiresAt: string | null; email: string | null }
}

const EXTRA_FIELDS: readonly (keyof OrgLicenseInput)[] = ['extra_package_krw', 'extra_months_left']

export default function OrgEditForm({ id, initial, initialStatus, storedLeft, storedBaseMonth, keyNow }: Props) {
  const router = useRouter()
  const confirm = useConfirm()
  const [input, setInput] = useState<OrgLicenseInput>(initial)
  const [status, setStatus] = useState(initialStatus)
  const [pending, setPending] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  // 추가 패키지 두 칸을 손댔는지 — 손댔으면 충전이다(손대지 않은 칸은 서버가 DB 값을 쓴다)
  const touched = {
    pkg: input.extra_package_krw.trim() !== initial.extra_package_krw.trim(),
    months: input.extra_months_left.trim() !== initial.extra_months_left.trim(),
  }
  const extraTouched = touched.pkg || touched.months
  // 손대지 않았으면 그 두 칸은 검사하지 않는다(추가분이 이미 다 지나간 기관도 다른 칸은 고칠 수 있게)
  const marks = validateInput(input).filter((m) => extraTouched || !EXTRA_FIELDS.includes(m.field))
  const hasErr = marks.some((m) => m.kind === 'err')
  const pv = calcPreview(input)

  // 저장하면 키에 들어갈 값 — 서버(updateOrg)와 같은 규칙
  const wantExpiry = kstEndOfDayIso(input.contract_end.trim())
  const wantEmail = input.contact_email.trim() || null
  const sameTime = (a: string | null, b: string | null) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null)
  const keyDiff: string[] = []
  if (pv.tier && pv.tier !== keyNow.tier) keyDiff.push(`PC 수: ${keyNow.tier ?? '비어 있음'} → ${pv.tier}`)
  if (wantExpiry && !sameTime(wantExpiry, keyNow.expiresAt)) {
    keyDiff.push(`만료: ${keyNow.expiresAt ? kstDateTime(keyNow.expiresAt) : '기한 없음'} → ${kstDateTime(wantExpiry)}`)
  }
  if (wantEmail !== keyNow.email) keyDiff.push(`구매자 메일: ${keyNow.email ?? '없음'} → ${wantEmail ?? '없음'}`)

  /** 저장 — 충전·상태 변경·키 값 변경이 있으면 「이번 저장으로 바뀌는 것」을 한 창에 모아 확인받는다(예전엔 3번 연달아 떴다) */
  async function handleSave() {
    if (pending || hasErr) return
    const notes: string[] = []
    if (extraTouched) {
      notes.push(`추가 패키지 충전 — 총액 ${won(Number(input.extra_package_krw) || 0)} · 남은 개월 ${touched.months ? `${input.extra_months_left.trim() || '0'}개월` : '지금 남은 개월 그대로'}. 이번 달부터 다시 세고, 이번 달 한도가 바로 바뀝니다.`)
    }
    const stopping = status !== initialStatus && status !== 'active'
    if (stopping) notes.push(`상태를 ${status}(으)로 바꿉니다 — 이 기관의 AI 크레딧 사용이 바로 멈춥니다.`)
    if (keyDiff.length > 0) notes.push(`키(앱 인증에 쓰는 값)도 함께 바뀝니다 — ${keyDiff.join(' · ')}`)
    if (notes.length > 0 && !(await confirm({
      title: '이번 저장으로 바뀌는 것',
      rows: [{ label: '기관', value: input.org_name.trim() || '—' }],
      list: notes,
      action: stopping ? '멈추고 저장' : '저장',
      danger: stopping,
    }))) return

    setPending(true)
    setNote(null)
    const res = await runAdminAction('기관 라이선스 수정', () => updateOrg(id, input, status, touched))
    setPending(false)
    if (res.status !== 'ok') return
    const { changed = [], keySynced = [], topup = false } = res.created ?? {}
    const parts: string[] = []
    if (changed.length > 0) parts.push(`바뀐 칸: ${changed.join(', ')}`)
    if (keySynced.length > 0) parts.push(`키에 함께 맞춘 칸: ${keySynced.join(', ')}`)
    if (topup) parts.push('추가 패키지를 충전했습니다')
    setNote(parts.length > 0 ? `저장했습니다 (${parts.join(' · ')}).` : '바뀐 값이 없어 그대로 두었습니다.')
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <div className={NOTE_INFO}>
        <b className="text-ink">수정</b> — 아래 값을 고치고 [저장]을 누르면 앱 DB에 바로 반영됩니다. 저장하면 키의 PC 수·만료·구매자 메일도 계약 값에 맞춰집니다(바뀌는 값이 있으면 저장 전에 보여 드립니다).
      </div>

      <OrgFieldGrid
        input={input}
        onChange={(key, value) => setInput((p) => ({ ...p, [key]: value }))}
        marks={marks}
        hide={['license_key']}
        idPrefix="oe"
        notes={{
          extra_package_krw: '이 칸이나 남은 개월을 바꾸면 충전으로 저장됩니다(이번 달부터 다시 셉니다).',
          extra_months_left: `지금 남은 개월입니다. 표에는 ${storedLeft}개월(기준 달 ${storedBaseMonth ?? '없음'})로 저장돼 있고, 달이 지날 때마다 서버가 줄여서 셉니다.`,
          contact_email: '키의 구매자 메일(buyer_email)도 같은 값으로 맞춥니다.',
          contract_end: '키는 종료일 밤 23:59:59(한국 시간)까지 쓸 수 있습니다.',
        }}
      />

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>상태</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <div>
            <label className={LABEL_CLS} htmlFor="oe-status">상태 <span className="font-mono font-normal text-ink-faint">status</span></label>
            <SelectField id="oe-status" size="sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              {ORG_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </SelectField>
            <p className={HINT_CLS}>active가 아니면 AI 크레딧 사용이 멈춥니다</p>
          </div>
        </div>
      </div>

      <div className={CARD_CLS}>
        <h2 className={CARD_TITLE_CLS}>검산 (저장하면 이렇게 됩니다)</h2>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div><dt className="text-xs text-ink-faint">이번 달 한도</dt><dd className="text-ink font-semibold">{won(pv.limit)}</dd></div>
          <div><dt className="text-xs text-ink-faint">1인당 이번 달 몫</dt><dd className="text-ink font-semibold">{won(pv.per)}</dd></div>
          <div><dt className="text-xs text-ink-faint">키의 PC 수 (tier)</dt><dd className="text-ink font-semibold">{pv.tier || '—'}</dd></div>
          <div><dt className="text-xs text-ink-faint">키 만료 (한국 시간)</dt><dd className="text-ink font-semibold">{wantExpiry ? kstDateTime(wantExpiry) : '—'}</dd></div>
        </dl>
        {keyDiff.length > 0 && (
          <p className="text-xs text-caution mt-3">지금 키 값과 다릅니다 — 저장하면 바뀝니다: {keyDiff.join(' · ')}</p>
        )}
      </div>

      {note && <div className={NOTE_OK}>{note}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={handleSave} disabled={pending || hasErr} className={BTN_PRIMARY}>
          {pending ? '저장하는 중…' : extraTouched ? '저장 (충전 포함)' : '저장'}
        </button>
        {hasErr && <span className="text-xs text-caution">붉게 표시된 칸을 먼저 고쳐 주세요.</span>}
      </div>
    </div>
  )
}
