'use client'

/**
 * @컴포넌트: SettingsClient
 * @설명: Admin Settings 페이지 클라이언트 인터랙션
 *        - 섹션별 독립 저장 (fetch → /api/admin/settings)
 *        - 저장 후 페이지 새로고침 없이 즉시 UI 반영
 *        - 저장 성공/실패 인라인 피드백
 *        - 위쪽 고정 목차(SettingsToc) + 저장 안 한 구역 점 + 저장 안 하고 떠나면 브라우저 경고 (2026-12-14 수정계획 5-9)
 */

import { useState, useRef, useEffect } from 'react'
import { Check, Loader2 } from 'lucide-react'
import SelectField from '@/components/common/SelectField'
import { Field } from '@/components/ui/Input'
import { HOME_FEATURED_PRODUCT_DEFAULT } from '@/lib/front-defaults'
import { parseTrialDailyCap, TRIAL_APPLY_URL_DEFAULT, TRIAL_DAILY_CAP_DEFAULT, TRIAL_DAILY_CAP_MAX } from '@/lib/trial'
import { createClient } from '@/lib/supabase/client'
import SettingsToc from './SettingsToc'

type Settings = Record<string, string>
type Section = 'general' | 'footer' | 'seo' | 'smtp' | 'bank' | 'notify' | 'company'

const SECTION_KEYS: Record<Section, string[]> = {
  // home_featured_product: 홈 대표 제품 slug — 홈의 요금·제품 소개 섹션에 이 제품만 보여준다.
  // 비면 기본 geniework, 일치하는 활성 상품이 없으면 전체 표시(lib/home-featured.ts).
  // trial_apply_url: 무료 체험 신청 버튼(상단 메뉴·요금 페이지)이 여는 주소 — 비면 기본
  // 구글 폼(lib/trial.ts). ⚠️ 체험 기간·횟수 문구는 어디에도 적지 않는다(정해진 것 없음).
  // manual_file_url: 사용설명서 HTML 파일의 저장소 주소 — 손님은 /manual 중계로 연다
  // (lib/manual.ts). 비면 대시보드의 「사용설명서 보기」 버튼이 숨겨진다.
  general: ['site_name', 'site_url', 'support_email', 'footer_copyright', 'home_featured_product', 'trial_apply_url', 'trial_daily_cap', 'manual_file_url'],
  // 조달청 등록번호는 공공 구매담당자가 가장 먼저 찾는 값이라 푸터·기관 도입 페이지에 노출한다.
  // front_settings는 key-value 구조라 컬럼 추가(마이그레이션) 없이 키만 늘리면 된다.
  footer:  ['footer_info', 'procurement_item_number', 'procurement_class_number'],
  seo:     ['seo_ga_tracking_id', 'seo_meta_title', 'seo_meta_description', 'seo_meta_keywords'],
  smtp:    ['smtp_host', 'smtp_port', 'smtp_encryption', 'smtp_username', 'smtp_password', 'smtp_from_email', 'smtp_from_name'],
  bank:    ['bank_transfer_enabled', 'bank_transfer_bank', 'bank_transfer_account_number', 'bank_transfer_account_holder'],
  // 관리자 알림 켬/끔 — lib/admin-notify.ts가 읽는다. 미설정은 켜짐(값이 'false'일 때만 끔).
  notify:  ['notify_new_order', 'notify_new_ticket'],
  // 견적서 공급자 정보 — 견적서 PDF에 그대로 인쇄된다. 푸터 정보와 별개(서로 영향 없음).
  // 하나라도 비면 견적서 발급이 차단된다(빈칸 있는 견적서 방지).
  company: ['company_name', 'company_biz_no', 'company_ceo', 'company_address', 'company_biz_type', 'company_biz_item', 'company_phone'],
}

const INPUT_CLS    = 'w-full bg-paper border border-rule text-ink text-sm rounded-xl px-4 py-2.5 focus:outline-none focus:border-mark placeholder:text-ink-faint'
const TEXTAREA_CLS = 'w-full bg-paper border border-rule text-ink text-sm rounded-xl px-4 py-3 focus:outline-none focus:border-mark placeholder:text-ink-faint resize-y'

/**
 * @함수명: displayValue
 * @설명: 화면 표시용 정규화 — 계좌이체 사용 여부는 미설정('')도 '비활성(false)'으로 보여준다.
 *        표시와 "저장 안 됨" 판정이 같은 규칙을 쓰도록 한 곳에 둔다. 서로 다르면
 *        활성↔비활성을 오갔다가 되돌려도 배지가 남는 오탐이 생긴다(검증에서 발견).
 * @매개변수: key - 설정 키 / value - 원본 값
 * @반환값: 화면·판정이 함께 쓰는 값
 */
function displayValue(key: string, value: string): string {
  if (key === 'bank_transfer_enabled') return value === 'true' ? 'true' : 'false'
  // 알림 스위치는 기본이 켜짐 — 미설정('')도 '켜짐(true)'으로 보여준다(admin-notify와 같은 규칙).
  if (key === 'notify_new_order' || key === 'notify_new_ticket') return value === 'false' ? 'false' : 'true'
  return value
}

/**
 * @함수명: sectionDirty
 * @설명: 카드의 현재 입력값이 마지막으로 저장된 값과 다른지 판정합니다.
 *        저장 안 한 변경이 있는 카드에 "저장 안 됨" 표시를 띄우는 유일한 기준이며,
 *        값을 넣어 검증할 수 있게 컴포넌트 밖의 순수 함수로 둡니다.
 *        비교는 화면 표시와 같은 정규화(displayValue)를 거친다.
 * @매개변수: keys - 카드가 저장하는 키 목록 / values - 현재 입력값 / saved - 마지막 저장값
 * @반환값: 하나라도 다르면 true
 */
function sectionDirty(keys: string[], values: Settings, saved: Settings): boolean {
  return keys.some(
    (key) => displayValue(key, values[key] ?? '') !== displayValue(key, saved[key] ?? ''),
  )
}

// ─── 저장 버튼 (섹션별 로딩·성공 상태 표시) ──────────────────────────────────

function SaveButton({
  section,
  saving,
  saved,
  onSave,
}: {
  section: Section
  saving: Section | null
  saved:  Section | null
  onSave: (s: Section) => void
}) {
  const isLoading = saving === section
  const isSaved   = saved  === section
  return (
    <button
      onClick={() => onSave(section)}
      disabled={isLoading}
      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-mark hover:brightness-95 disabled:opacity-60 text-white font-semibold text-sm px-5 py-3 sm:py-2.5 rounded-xl transition-colors"
    >
      {isLoading && <Loader2 size={14} className="animate-spin" />}
      {isSaved   && <Check   size={14} />}
      {isLoading ? '저장 중…' : isSaved ? '저장됨!' : '저장'}
    </button>
  )
}

// ─── 레이블 + 인풋 래퍼 ──────────────────────────────────────────────────────

function SettingRow({
  label, htmlFor, children,
}: { label: string; htmlFor: string; children: React.ReactNode }) {
  // 연결(이름표↔입력칸)은 공용 Field가 처리한다 — 모양은 그대로.
  // 이름을 SettingRow로 바꾼 이유: 공용 부품 ui/Input의 Field와 이름이 같아 헷갈렸다.
  // htmlFor는 필수 — 자식이 여럿인 줄(입력칸 + 버튼)에서 자동 연결이 조용히 실패했다.
  return (
    <Field label={label} htmlFor={htmlFor} className="" labelClassName="block text-sm text-ink-soft mb-1.5">
      {children}
    </Field>
  )
}

/** 목차 순서와 이름 — 카드가 화면에 놓인 순서 그대로 */
const TOC_SECTIONS: [Section, string][] = [
  ['general', '일반 설정'],
  ['footer', '푸터 정보'],
  ['seo', 'SEO 설정'],
  ['bank', '계좌이체'],
  ['notify', '관리자 알림'],
  ['company', '견적서 공급자 정보'],
  ['smtp', 'SMTP 설정'],
]

// ─── 섹션 카드 래퍼 ──────────────────────────────────────────────────────────

function SectionCard({
  id,
  title,
  description,
  children,
  footer,
  dirty,
}: {
  /** 목차가 가리키는 자리 */
  id: string
  title: string
  description: string
  children: React.ReactNode
  footer: React.ReactNode
  /** 저장 안 한 변경이 있으면 헤더에 "저장 안 됨" 표시 */
  dirty?: boolean
}) {
  return (
    <div id={id} className="scroll-mt-32 border border-rule bg-paper-raised rounded-card overflow-hidden">
      <div className="px-6 py-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <p className="text-xs text-ink-faint mt-0.5">{description}</p>
        </div>
        {dirty && (
          <span className="shrink-0 text-[10px] font-semibold text-caution bg-caution-soft border border-caution/20 px-2 py-0.5 rounded-full">
            저장 안 됨
          </span>
        )}
      </div>
      <div className="p-6 space-y-4">{children}</div>
      <div className="px-6 pb-5">{footer}</div>
    </div>
  )
}

// ─── 메인 컴포넌트 ────────────────────────────────────────────────────────────

export default function SettingsClient({ initial }: { initial: Settings }) {
  const [values, setValues] = useState<Settings>(initial)
  // 마지막으로 저장된 값 — "저장 안 됨" 판정의 비교 기준. 저장 성공 시 갱신된다.
  const [savedValues, setSavedValues] = useState<Settings>(initial)
  const [saving, setSaving] = useState<Section | null>(null)
  const [saved,  setSaved]  = useState<Section | null>(null)
  const [error,  setError]  = useState<string | null>(null)
  // "저장됨" 표시를 되돌리는 예약. 다시 저장하면 이전 예약을 취소하고, 화면을 떠날 때도 정리한다.
  const savedResetRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (savedResetRef.current) clearTimeout(savedResetRef.current) }, [])

  function update(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  // ─── 사용설명서 파일 올리기 — 로고 올리기와 같은 방식(저장소 업로드 → 공개 주소를 값에 채움) ──
  const [manualUploading, setManualUploading] = useState(false)
  const [manualUploadError, setManualUploadError] = useState('')
  const manualFileRef = useRef<HTMLInputElement>(null)

  /**
   * @함수명: handleManualUpload
   * @설명: 설명서 파일(HTML 또는 PDF)을 manuals 보관함에 올리고 공개 주소를 입력칸에 채웁니다.
   *        파일 내용은 손대지 않고 그대로 올립니다. DB 반영은 「일반 설정 저장」을 눌러야 됩니다.
   * @매개변수: e - 파일 선택 이벤트
   */
  async function handleManualUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setManualUploading(true)
    setManualUploadError('')

    const supabase = createClient()
    // 확장자로 형식을 정한다 — /manual 중계가 주소 끝(.pdf)을 보고 PDF로 내보낸다
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.${isPdf ? 'pdf' : 'html'}`
    const { data, error: uploadErr } = await supabase.storage
      .from('manuals')
      .upload(filename, file, { upsert: true, contentType: isPdf ? 'application/pdf' : 'text/html' })

    if (uploadErr) {
      // 원문은 영문이라 화면에 내보내지 않는다. 사유는 브라우저 기록에만 남긴다.
      console.error('[settings] 설명서 업로드 실패:', uploadErr.message)
      // 가장 흔한 두 원인은 문구로 구분 — 보관함 미생성(064 SQL 미실행)과 그 외
      setManualUploadError(
        /bucket not found/i.test(uploadErr.message)
          ? '설명서 보관함이 아직 만들어지지 않았습니다. 064 SQL을 먼저 실행해 주세요.'
          : '파일 업로드에 실패했습니다. HTML 또는 PDF 파일(30MB 이하)인지 확인한 뒤 다시 시도해 주세요.',
      )
      setManualUploading(false)
      if (manualFileRef.current) manualFileRef.current.value = ''
      return
    }

    const { data: { publicUrl } } = supabase.storage.from('manuals').getPublicUrl(data.path)
    update('manual_file_url', publicUrl)
    setManualUploading(false)
    if (manualFileRef.current) manualFileRef.current.value = ''
  }

  async function saveSection(section: Section) {
    setError(null)
    const cap = (values.trial_daily_cap ?? '').trim()
    if (section === 'general' && cap && parseTrialDailyCap(cap) === null) {
      setError(`하루 체험 키 수는 1부터 ${TRIAL_DAILY_CAP_MAX}까지의 숫자로 써 주세요.`)
      return
    }
    setSaving(section)

    const body: Settings = {}
    for (const key of SECTION_KEYS[section]) {
      body[key] = values[key] ?? ''
    }

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error()
      setSaved(section)
      // 저장 성공 → 이 카드의 비교 기준을 방금 저장한 값으로 갱신("저장 안 됨" 표시 해제)
      setSavedValues((prev) => ({ ...prev, ...body }))
      if (savedResetRef.current) clearTimeout(savedResetRef.current)
      savedResetRef.current = setTimeout(() => setSaved(null), 3000)
    } catch {
      setError('저장에 실패했습니다. 다시 시도해주세요.')
    } finally {
      setSaving(null)
    }
  }

  const btnProps = { saving, saved, onSave: saveSection }

  // 목차 — 화면에 놓인 순서 그대로. 점은 카드의 「저장 안 됨」과 같은 판정
  const tocItems = TOC_SECTIONS.map(([section, title]) => ({
    id: `settings-${section}`,
    title,
    dirty: sectionDirty(SECTION_KEYS[section], values, savedValues),
  }))
  const anyDirty = tocItems.some((it) => it.dirty)

  // 저장 안 한 구역이 있을 때 창을 닫거나 새로 고치면 브라우저가 경고한다(문구는 브라우저가 정한다).
  // 관리자 메뉴로 옮겨 가는 화면 안 이동은 잡지 않는다 — 그건 목차의 점으로 알린다.
  useEffect(() => {
    if (!anyDirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [anyDirty])

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-ink font-serif">설정</h1>
        <p className="text-sm text-ink-soft mt-1">사이트 전반 설정을 구성합니다.</p>
      </div>

      {error && (
        <div className="bg-danger-soft border border-danger/30 text-danger text-sm px-4 py-3 rounded-xl">
          {error}
        </div>
      )}

      <SettingsToc items={tocItems} />

      {/* 넓은 화면에서 가로폭을 활용하도록 섹션 카드를 2열 그리드로 배치 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      {/* ── General Settings ─────────────────────────────────────────────── */}
      <SectionCard
        title="일반 설정"
        id="settings-general"
        dirty={sectionDirty(SECTION_KEYS['general'], values, savedValues)}
        description="기본 사이트 구성"
        footer={<SaveButton section="general" {...btnProps} />}
      >
        <SettingRow label="사이트 이름" htmlFor="admin-set-site-name">
          <input id="admin-set-site-name" value={values.site_name ?? ''} onChange={(e) => update('site_name', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="사이트 URL" htmlFor="admin-set-site-url">
          <input id="admin-set-site-url" type="url" value={values.site_url ?? ''} onChange={(e) => update('site_url', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="고객지원 이메일" htmlFor="admin-set-support-email">
          <input id="admin-set-support-email" type="email" value={values.support_email ?? ''} onChange={(e) => update('support_email', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="푸터 저작권" htmlFor="admin-set-footer-copyright">
          <input id="admin-set-footer-copyright" value={values.footer_copyright ?? ''} onChange={(e) => update('footer_copyright', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="홈 대표 제품 (제품 주소 이름)" htmlFor="admin-set-home-featured-product">
          <input id="admin-set-home-featured-product"
            value={values.home_featured_product ?? ''}
            onChange={(e) => update('home_featured_product', e.target.value)}
            placeholder={HOME_FEATURED_PRODUCT_DEFAULT}
            className={INPUT_CLS}
          />
          <p className="text-xs text-ink-faint mt-1.5">
            홈 화면에 이 제품 하나만 보여줍니다. 비워 두면 {HOME_FEATURED_PRODUCT_DEFAULT}, 해당 제품이 없거나
            판매 중지 상태면 판매 중인 제품 전체가 보입니다. 요금 페이지·제품 목록에는 영향이 없습니다.
          </p>
        </SettingRow>
        <SettingRow label="무료 체험 신청 주소" htmlFor="admin-set-trial-apply-url">
          <input id="admin-set-trial-apply-url"
            type="text"
            inputMode="url"
            value={values.trial_apply_url ?? ''}
            onChange={(e) => update('trial_apply_url', e.target.value)}
            placeholder={TRIAL_APPLY_URL_DEFAULT}
            className={INPUT_CLS}
          />
          <p className="text-xs text-ink-faint mt-1.5">
            「무료 체험 신청」 버튼이 여는 주소입니다. <strong>/trial</strong>이면 사이트 안 체험 화면이 같은 창에서 열리고
            로그인한 회원에게 체험 키를 바로 드립니다. 설문 같은 바깥 주소면 새 창으로 열고, 체험 화면의 바로 발급은 꺼집니다.
            비워 두고 저장하면 버튼이 사이트에서 숨겨집니다. 바꾸면 1분 안에 반영됩니다.
          </p>
        </SettingRow>
        <SettingRow label="하루에 내주는 체험 키 수" htmlFor="admin-set-trial-daily-cap">
          <input id="admin-set-trial-daily-cap"
            type="text"
            inputMode="numeric"
            value={values.trial_daily_cap ?? ''}
            onChange={(e) => update('trial_daily_cap', e.target.value)}
            placeholder={String(TRIAL_DAILY_CAP_DEFAULT)}
            className={INPUT_CLS}
          />
          <p className="text-xs text-ink-faint mt-1.5">
            한국 날짜로 하루에 나가는 수입니다. 비워 두면 {TRIAL_DAILY_CAP_DEFAULT}개입니다. 이 수에 닿으면 그날 한 번 고객지원 이메일로 알려 드립니다.
          </p>
        </SettingRow>
        <SettingRow label="사용설명서 파일 (PDF 또는 HTML)" htmlFor="admin-set-manual-file-url">
          <div className="flex items-center gap-2">
            <input id="admin-set-manual-file-url"
              value={values.manual_file_url ?? ''}
              onChange={(e) => update('manual_file_url', e.target.value)}
              placeholder="아래 「파일 올리기」를 누르면 자동으로 채워집니다"
              className={INPUT_CLS}
            />
            <label className="shrink-0 inline-flex items-center border border-rule rounded-xl px-4 py-2.5 text-sm text-ink-soft hover:text-ink hover:border-mark cursor-pointer transition-colors">
              {manualUploading ? '올리는 중…' : '파일 올리기'}
              <input
                ref={manualFileRef}
                type="file"
                accept=".pdf,application/pdf,.html,.htm,text/html"
                onChange={handleManualUpload}
                disabled={manualUploading}
                className="hidden"
              />
            </label>
          </div>
          {manualUploadError && <p className="text-xs text-caution mt-1.5">{manualUploadError}</p>}
          <p className="text-xs text-ink-faint mt-1.5">
            사이트 「사용 설명서」(/manual)와 대시보드 라이선스 화면의 「사용설명서 보기」 버튼이 여는 파일입니다.
            계좌이체 안내 메일에 붙는 PDF는 따로입니다(코드에 들어 있어 바꾸려면 개발 작업 필요). 파일을 올린 뒤
            반드시 「저장」을 눌러야 반영됩니다. 비워 두고 저장하면 버튼이 숨겨집니다.
          </p>
        </SettingRow>
      </SectionCard>

      {/* ── Footer Information ───────────────────────────────────────────── */}
      <SectionCard
        title="푸터 정보"
        id="settings-footer"
        dirty={sectionDirty(SECTION_KEYS['footer'], values, savedValues)}
        description="사이트 하단에 표시되는 사업자 정보. 줄바꿈(Enter)과 여백이 그대로 반영됩니다."
        footer={<SaveButton section="footer" {...btnProps} />}
      >
        <div>
          {/* 이 칸만 구역에 하나뿐이라 자기 이름표가 없다(구역 제목이 이름 구실을 한다).
              화면낭독기에는 구역 제목이 전달되지 않으므로 칸 자신에게 이름을 준다. */}
          <textarea
            value={values.footer_info ?? ''}
            onChange={(e) => update('footer_info', e.target.value)}
            rows={5}
            aria-label="푸터 정보"
            placeholder={'사업자등록번호: 000-00-00000\n대표: 홍길동\n통신판매업신고: 2024-서울강남-00000\n이메일: support@corezent.com'}
            className={TEXTAREA_CLS}
          />
          <p className="text-xs text-ink-faint mt-1.5">입력한 줄바꿈 그대로 Footer에 출력됩니다.</p>
        </div>

        <SettingRow label="조달청 물품식별번호" htmlFor="admin-set-procurement-item-number">
          <input id="admin-set-procurement-item-number"
            value={values.procurement_item_number ?? ''}
            onChange={(e) => update('procurement_item_number', e.target.value)}
            placeholder="예: 26391406"
            className={INPUT_CLS}
          />
        </SettingRow>
        <SettingRow label="조달청 물품분류번호" htmlFor="admin-set-procurement-class-number">
          <input id="admin-set-procurement-class-number"
            value={values.procurement_class_number ?? ''}
            onChange={(e) => update('procurement_class_number', e.target.value)}
            placeholder="예: 43232698"
            className={INPUT_CLS}
          />
        </SettingRow>
        <p className="text-xs text-ink-faint">
          입력하면 푸터와 기관 도입 페이지에 표시됩니다. 비워 두면 그 줄이 아예 나오지 않습니다.
        </p>
      </SectionCard>

      {/* ── SEO Settings ─────────────────────────────────────────────────── */}
      <SectionCard
        title="SEO 설정"
        id="settings-seo"
        dirty={sectionDirty(SECTION_KEYS['seo'], values, savedValues)}
        description="검색 엔진 최적화 및 분석 설정"
        footer={<SaveButton section="seo" {...btnProps} />}
      >
        <SettingRow label="Google Analytics 추적 ID (UA-1xxxxx) 또는 (G-xxxxxx)" htmlFor="admin-set-seo-ga-tracking-id">
          <input id="admin-set-seo-ga-tracking-id"
            value={values.seo_ga_tracking_id ?? ''}
            onChange={(e) => update('seo_ga_tracking_id', e.target.value)}
            placeholder="G-XXXXXXXXXX"
            className={INPUT_CLS}
          />
        </SettingRow>
        <SettingRow label="메타 제목" htmlFor="admin-set-seo-meta-title">
          <input id="admin-set-seo-meta-title" value={values.seo_meta_title ?? ''} onChange={(e) => update('seo_meta_title', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="메타 설명" htmlFor="admin-set-seo-meta-description">
          <textarea id="admin-set-seo-meta-description"
            value={values.seo_meta_description ?? ''}
            onChange={(e) => update('seo_meta_description', e.target.value)}
            rows={3}
            className={TEXTAREA_CLS}
          />
        </SettingRow>
        <SettingRow label="메타 키워드" htmlFor="admin-set-seo-meta-keywords">
          <textarea id="admin-set-seo-meta-keywords"
            value={values.seo_meta_keywords ?? ''}
            onChange={(e) => update('seo_meta_keywords', e.target.value)}
            rows={2}
            placeholder="ChatGPT, AI Writer, AI Image Generator, AI Chat"
            className={TEXTAREA_CLS}
          />
        </SettingRow>
      </SectionCard>

      {/* ── 계좌이체(무통장 입금) 설정 ──────────────────────────────────── */}
      <SectionCard
        title="계좌이체(무통장 입금)"
        id="settings-bank"
        dirty={sectionDirty(SECTION_KEYS['bank'], values, savedValues)}
        description="상품 상세 페이지 결제방법에 '계좌이체'를 노출합니다. 활성화하려면 계좌번호까지 입력하세요."
        footer={<SaveButton section="bank" {...btnProps} />}
      >
        <SettingRow label="계좌이체 결제 사용" htmlFor="admin-set-bank-transfer-enabled">
          <SelectField id="admin-set-bank-transfer-enabled"
            size="md"
            value={displayValue('bank_transfer_enabled', values.bank_transfer_enabled ?? '')}
            onChange={(e) => update('bank_transfer_enabled', e.target.value)}
          >
            <option value="false">비활성</option>
            <option value="true">활성</option>
          </SelectField>
        </SettingRow>
        <SettingRow label="은행" htmlFor="admin-set-bank-transfer-bank">
          <input id="admin-set-bank-transfer-bank" value={values.bank_transfer_bank ?? ''} onChange={(e) => update('bank_transfer_bank', e.target.value)} placeholder="예: 국민은행" className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="계좌번호" htmlFor="admin-set-bank-transfer-account-number">
          <input id="admin-set-bank-transfer-account-number" value={values.bank_transfer_account_number ?? ''} onChange={(e) => update('bank_transfer_account_number', e.target.value)} placeholder="예: 123456-01-234567" className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="예금주" htmlFor="admin-set-bank-transfer-account-holder">
          <input id="admin-set-bank-transfer-account-holder" value={values.bank_transfer_account_holder ?? ''} onChange={(e) => update('bank_transfer_account_holder', e.target.value)} placeholder="예: 홍길동" className={INPUT_CLS} />
        </SettingRow>
        <p className="text-xs text-ink-faint">
          계좌이체는 자동 갱신이 없어 <b className="text-ink-soft">1회 결제</b>로 기록됩니다. 입금 확인은 <b className="text-ink-soft">주문</b> 화면에서 [결제 확인]으로 처리합니다. 지니워크는 이때 라이선스가 자동 발급·메일 발송되고, 그 밖의 제품은 라이선스를 직접 발급해야 합니다.
        </p>
      </SectionCard>

      {/* ── 관리자 알림 설정 ─────────────────────────────────────────────── */}
      <SectionCard
        title="관리자 알림"
        id="settings-notify"
        dirty={sectionDirty(SECTION_KEYS['notify'], values, savedValues)}
        description="새 주문·새 고객지원 티켓이 생기면 지원 이메일로 알림 메일을 보냅니다. 기본은 모두 켜짐입니다."
        footer={<SaveButton section="notify" {...btnProps} />}
      >
        <SettingRow label="새 주문 알림 (카드·계좌이체)" htmlFor="admin-set-notify-new-order">
          <SelectField id="admin-set-notify-new-order"
            size="md"
            value={displayValue('notify_new_order', values.notify_new_order ?? '')}
            onChange={(e) => update('notify_new_order', e.target.value)}
          >
            <option value="true">켜짐</option>
            <option value="false">꺼짐</option>
          </SelectField>
        </SettingRow>
        <SettingRow label="새 고객지원 티켓 알림" htmlFor="admin-set-notify-new-ticket">
          <SelectField id="admin-set-notify-new-ticket"
            size="md"
            value={displayValue('notify_new_ticket', values.notify_new_ticket ?? '')}
            onChange={(e) => update('notify_new_ticket', e.target.value)}
          >
            <option value="true">켜짐</option>
            <option value="false">꺼짐</option>
          </SelectField>
        </SettingRow>
        <p className="text-xs text-ink-faint">
          받는 주소는 <b className="text-ink-soft">일반 설정의 고객지원 이메일</b>입니다. 주소가 비어 있으면 알림을 건너뛰고 모니터링 로그에 남깁니다. 새 문의 알림은 별도 스위치 없이 항상 발송됩니다(스팸은 자동 차단).
        </p>
      </SectionCard>

      {/* ── 견적서 공급자 정보 ───────────────────────────────────────────── */}
      <SectionCard
        title="견적서 공급자 정보"
        id="settings-company"
        dirty={sectionDirty(SECTION_KEYS['company'], values, savedValues)}
        description="견적서 PDF의 공급자 칸에 그대로 인쇄됩니다. 푸터 정보와 별개이며, 하나라도 비면 견적서 발급이 막힙니다."
        footer={<SaveButton section="company" {...btnProps} />}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SettingRow label="상호(법인명)" htmlFor="admin-set-company-name">
            <input id="admin-set-company-name" value={values.company_name ?? ''} onChange={(e) => update('company_name', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
          <SettingRow label="사업자등록번호" htmlFor="admin-set-company-biz-no">
            <input id="admin-set-company-biz-no" value={values.company_biz_no ?? ''} onChange={(e) => update('company_biz_no', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
          <SettingRow label="대표자" htmlFor="admin-set-company-ceo">
            <input id="admin-set-company-ceo" value={values.company_ceo ?? ''} onChange={(e) => update('company_ceo', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
          <SettingRow label="전화번호" htmlFor="admin-set-company-phone">
            <input id="admin-set-company-phone" value={values.company_phone ?? ''} onChange={(e) => update('company_phone', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
          <SettingRow label="업태" htmlFor="admin-set-company-biz-type">
            <input id="admin-set-company-biz-type" value={values.company_biz_type ?? ''} onChange={(e) => update('company_biz_type', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
          <SettingRow label="종목" htmlFor="admin-set-company-biz-item">
            <input id="admin-set-company-biz-item" value={values.company_biz_item ?? ''} onChange={(e) => update('company_biz_item', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
        </div>
        <SettingRow label="주소" htmlFor="admin-set-company-address">
          <input id="admin-set-company-address" value={values.company_address ?? ''} onChange={(e) => update('company_address', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
      </SectionCard>

      {/* ── SMTP Settings ────────────────────────────────────────────────── */}
      <SectionCard
        title="SMTP 설정"
        id="settings-smtp"
        dirty={sectionDirty(SECTION_KEYS['smtp'], values, savedValues)}
        description="이메일 발송 설정"
        footer={<SaveButton section="smtp" {...btnProps} />}
      >
        <SettingRow label="SMTP 호스트" htmlFor="admin-set-smtp-host">
          <input id="admin-set-smtp-host" value={values.smtp_host ?? ''} onChange={(e) => update('smtp_host', e.target.value)} placeholder="smtp.example.com" className={INPUT_CLS} />
        </SettingRow>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SettingRow label="SMTP 포트" htmlFor="admin-set-smtp-port">
            <input id="admin-set-smtp-port" type="number" value={values.smtp_port ?? ''} onChange={(e) => update('smtp_port', e.target.value)} className={INPUT_CLS} />
          </SettingRow>
          <SettingRow label="암호화" htmlFor="admin-set-smtp-encryption">
            <input id="admin-set-smtp-encryption" value={values.smtp_encryption ?? ''} onChange={(e) => update('smtp_encryption', e.target.value)} placeholder="tls / ssl" className={INPUT_CLS} />
          </SettingRow>
        </div>
        <SettingRow label="SMTP 사용자 이름" htmlFor="admin-set-smtp-username">
          <input id="admin-set-smtp-username" value={values.smtp_username ?? ''} onChange={(e) => update('smtp_username', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="SMTP 비밀번호" htmlFor="admin-set-smtp-password">
          <input id="admin-set-smtp-password" type="password" value={values.smtp_password ?? ''} onChange={(e) => update('smtp_password', e.target.value)} placeholder="••••••••" className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="발신 이메일" htmlFor="admin-set-smtp-from-email">
          <input id="admin-set-smtp-from-email" value={values.smtp_from_email ?? ''} onChange={(e) => update('smtp_from_email', e.target.value)} placeholder="no-reply@corezent.com" className={INPUT_CLS} />
        </SettingRow>
        <SettingRow label="발신자 이름" htmlFor="admin-set-smtp-from-name">
          <input id="admin-set-smtp-from-name" value={values.smtp_from_name ?? ''} onChange={(e) => update('smtp_from_name', e.target.value)} className={INPUT_CLS} />
        </SettingRow>
      </SectionCard>

      {/* ── 할인코드 안내 (정적) — 생성·관리는 Lemon Squeezy 대시보드에서 ──── */}
      <div className="border border-rule bg-paper-raised rounded-card overflow-hidden">
        <div className="px-6 py-4">
          <h2 className="text-sm font-semibold text-ink">할인코드 (Lemon Squeezy)</h2>
          <p className="text-xs text-ink-faint mt-0.5">결제는 LS가 처리하므로 할인코드도 LS 대시보드에서 생성·관리합니다.</p>
        </div>
        <div className="p-6 space-y-3 text-sm text-ink-soft leading-relaxed">
          <p>
            LS 대시보드 → <strong className="text-ink">Store → Discounts</strong>에서 코드를 만들면
            (정률/정액, 적용 상품, 사용 횟수·기간 제한 설정 가능) 구매자가 요금제 페이지의
            할인코드 입력칸 또는 결제 화면에서 바로 사용할 수 있습니다.
          </p>
          <p className="text-xs text-ink-faint">
            마케팅 링크로 자동 적용하려면: <code className="font-mono text-mark">corezent.com/pricing?discount=코드</code>
          </p>
          <a
            href="https://app.lemonsqueezy.com/discounts"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-mark hover:underline font-medium"
          >
            LS 할인코드 관리 열기 ↗
          </a>
        </div>
      </div>
      </div>
    </div>
  )
}
