'use client'

/**
 * @컴포넌트: ProductForm
 * @설명: 제품 추가/수정 폼 — 제품 정보 + 가격 플랜 관리
 *        Logo: URL 직접 입력 또는 파일 업로드 (상호 배타적)
 */

import { useState, useRef, useId } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, Upload, X, Tag, Sparkles, LayoutGrid, Image as ImageIcon, HelpCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { validateOptionRows } from '@/lib/product-validation'
import { PRODUCT_BADGE_COLORS_PAPER } from '@/lib/products'
import OptionTable from './OptionTable'
import SelectField from '@/components/common/SelectField'
import { Field } from '@/components/ui/Input'
import FeatureImageUpload from './FeatureImageUpload'
import nextDynamic from 'next/dynamic'
import Image from 'next/image'

// 설명 문서 편집기(TipTap)는 admin·클라이언트에서만 로드 — 번들 영향 최소화(ssr:false).
// (파일 상단에 export const dynamic이 없어 충돌은 없지만, 컨벤션대로 next/dynamic은 nextDynamic으로 alias)
const RichTextEditor = nextDynamic(() => import('@/components/admin/RichTextEditor'), {
  ssr: false,
  loading: () => <div className="border border-rule rounded-lg bg-paper h-48 animate-pulse max-w-4xl" aria-hidden />,
})

export interface PriceEntry {
  id?: string
  type: 'subscription' | 'one_time'
  interval: 'monthly' | 'annual' | ''
  price: string
  lemon_squeezy_variant_id: string
  checkout_url: string
  // v2 옵션 행 — 각 행이 하나의 옵션 조합(라벨·라이선스 tier)
  option_axis1_label: string   // 축1 값 (예: 월간)
  option_axis2_label: string   // 축2 값 (예: 3PC용 · 축 1개면 비움)
  license_tier: string         // 라이선스 tier (1pc/3pc/5pc/10pc/lite/pro/max · 비면 slug fallback)
  sort_order: string           // 표시 순서 번호 (오름차순 · 041 컬럼). 작을수록 먼저
}

export interface ProductFeatureEntry {
  icon: string
  image_url: string
  title: string
  description: string
}

export interface ProductFaqEntry {
  question: string
  answer: string
}

export interface ProductFormData {
  name: string
  slug: string
  tagline: string
  // 목록 전용 짧은 소개(plain text) — /product 목록·홈 제품 섹션·SEO 메타에 사용. 상세 본문은 description(리치 HTML)
  list_description: string
  description: string
  category: string
  category_group: string
  // 옵션 축 제목 (v2 — 공개 카드 드롭다운 제목). 옵션 값·가격·tier는 prices 각 행에 있다.
  option_axis1_name: string
  option_axis2_name: string
  badge_text: string
  badge_color: 'blue' | 'green' | 'yellow'
  logo_url: string
  manual_url: string
  // 조달청 등록번호(054) — 둘 다 비면 공개 화면에 조달청 배지를 그리지 않는다
  procurement_class_number: string
  procurement_item_number: string
  is_active: boolean
  tags: string[]
  pricing_features: string[]
  product_features: ProductFeatureEntry[]
  hero_image_url: string
  screenshots: string[]
  system_requirements: string
  version_info_url: string
  faqs: ProductFaqEntry[]
  prices: PriceEntry[]
}

interface Props {
  initialData?: ProductFormData
  onSubmit: (data: ProductFormData) => Promise<{ error?: string }>
  submitLabel: string
}

const emptyPrice = (): PriceEntry => ({ type: 'subscription', interval: 'monthly', price: '', lemon_squeezy_variant_id: '', checkout_url: '', option_axis1_label: '', option_axis2_label: '', license_tier: '', sort_order: '' })

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function ProductRow({
  label, htmlFor, children,
}: { label: string; htmlFor: string; children: React.ReactNode }) {
  // 연결(이름표↔입력칸)은 공용 Field가 처리한다 — 모양은 그대로.
  return (
    <Field
      label={label}
      htmlFor={htmlFor}
      className="space-y-1.5"
      labelClassName="block text-xs font-medium text-ink-soft uppercase tracking-wider"
    >
      {children}
    </Field>
  )
}

/**
 * @컴포넌트: ProductRowGroup
 * @설명: 이름표 + "입력칸 하나로 볼 수 없는 덩어리"(리치 에디터·이미지 업로더·여러 개 묶음).
 *        이런 자리는 <label for>로 가리킬 대상이 없다 — contenteditable이나 <div>는
 *        이름표가 가리킬 수 있는 요소가 아니다. 예전에는 그래도 htmlFor를 내보내
 *        존재하지 않는 id나 <div>를 가리켰고, 점검 도구에만 "연결됨"으로 보였다.
 *        대신 덩어리 전체를 하나의 묶음(group)으로 선언하고 그 묶음에 이름을 준다 —
 *        화면낭독기가 "설명, 묶음"처럼 읽어 안에 들어왔다는 것을 알려 준다.
 *        모양은 바뀌지 않는다(span·div는 화면에 아무 영향이 없다).
 */
function ProductRowGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const labelId = useId()
  return (
    <div className="space-y-1.5">
      <span id={labelId} className="block text-xs font-medium text-ink-soft uppercase tracking-wider">{label}</span>
      <div role="group" aria-labelledby={labelId}>{children}</div>
    </div>
  )
}

const inputCls = 'w-full bg-paper border border-rule text-ink text-sm rounded-lg px-3 py-2.5 focus:outline-none focus:border-mark placeholder:text-ink-faint'

/**
 * @함수명: hasNonDigit
 * @설명: 조달청 등록번호 입력값에 숫자 외 문자가 섞였는지 알려줍니다.
 *        알려주기만 하고 저장을 막지는 않습니다 — 나중에 하이픈 등 다른 표기가 올 수 있어
 *        형식을 강제하지 않습니다.
 * @매개변수: value - 입력칸의 현재 값
 * @반환값: 값이 있고 숫자 외 문자가 섞였으면 true
 */
function hasNonDigit(value: string): boolean {
  const v = value.trim()
  return v !== '' && !/^\d+$/.test(v)
}

export default function ProductForm({ initialData, onSubmit, submitLabel }: Props) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [slugManual, setSlugManual] = useState(!!initialData?.slug)

  // URL 직접 입력 vs 파일 업로드 모드 (상호 배타적)
  const [logoMode, setLogoMode] = useState<'url' | 'file' | null>(
    initialData?.logo_url ? 'url' : null
  )
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')

  const [form, setForm] = useState<ProductFormData>(
    initialData ?? {
      name: '',
      slug: '',
      tagline: '',
      list_description: '',
      description: '',
      category: 'desktop',
      category_group: '',
      option_axis1_name: '',
      option_axis2_name: '',
      badge_text: '',
      badge_color: 'blue',
      logo_url: '',
      manual_url: '',
      procurement_class_number: '',
      procurement_item_number: '',
      is_active: true,
      tags: [],
      pricing_features: [],
      product_features: [],
      hero_image_url: '',
      screenshots: [],
      system_requirements: '',
      version_info_url: '',
      faqs: [],
      prices: [emptyPrice()],
    }
  )

  function set(key: keyof ProductFormData, value: unknown) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function handleNameChange(e: React.ChangeEvent<HTMLInputElement>) {
    const name = e.target.value
    set('name', name)
    if (!slugManual) set('slug', slugify(name))
  }

  // 태그 칩 입력 — Enter/쉼표로 추가(최대 5개·중복 제외), Backspace로 마지막 제거
  const [tagInput, setTagInput] = useState('')
  function addTag() {
    const t = tagInput.trim()
    if (t && form.tags.length < 5 && !form.tags.includes(t)) set('tags', [...form.tags, t])
    setTagInput('')
  }
  function removeTag(i: number) {
    set('tags', form.tags.filter((_, idx) => idx !== i))
  }
  function handleTagKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag() }
    else if (e.key === 'Backspace' && !tagInput && form.tags.length > 0) set('tags', form.tags.slice(0, -1))
  }

  // Logo URL 직접 입력
  function handleLogoUrlChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    set('logo_url', val)
    setLogoMode(val ? 'url' : null)
    setUploadError('')
  }

  // Logo 파일 업로드 → Supabase Storage
  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    setUploadError('')

    const supabase = createClient()
    const ext = file.name.split('.').pop() ?? 'png'
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`

    const { data, error: uploadErr } = await supabase.storage
      .from('logos')
      .upload(filename, file, { upsert: true })

    if (uploadErr) {
      // 원문은 영문이라 화면에 내보내지 않는다. 사유는 브라우저 기록에만 남긴다.
      console.error('[products] 로고 업로드 실패:', uploadErr.message)
      setUploadError('이미지 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.')
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    const { data: { publicUrl } } = supabase.storage
      .from('logos')
      .getPublicUrl(data.path)

    set('logo_url', publicUrl)
    setLogoMode('file')
    setUploading(false)
  }

  // Logo 초기화
  function clearLogo() {
    set('logo_url', '')
    setLogoMode(null)
    setUploadError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function addPrice() {
    // 새 옵션엔 다음 순서 번호를 자동 부여(기존 최대 + 1) — 관리자는 번호만 바꿔 순서 조정
    const nextOrder = form.prices.reduce((m, p) => Math.max(m, parseInt(p.sort_order || '0', 10) || 0), 0) + 1
    set('prices', [...form.prices, { ...emptyPrice(), sort_order: String(nextOrder) }])
  }

  function removePrice(idx: number) {
    set('prices', form.prices.filter((_, i) => i !== idx))
  }

  function updatePrice(idx: number, key: keyof PriceEntry, value: string) {
    const updated = form.prices.map((p, i) => {
      if (i !== idx) return p
      const next: PriceEntry = { ...p, [key]: value }
      if (key === 'type' && value === 'one_time') next.interval = ''
      if (key === 'type' && value === 'subscription' && !next.interval) next.interval = 'monthly'
      return next
    })
    set('prices', updated)
  }

  // 스크린샷(복수) 배열 조작
  function addScreenshot() {
    set('screenshots', [...form.screenshots, ''])
  }
  function updateScreenshot(idx: number, url: string) {
    set('screenshots', form.screenshots.map((s, i) => (i === idx ? url : s)))
  }
  function removeScreenshot(idx: number) {
    set('screenshots', form.screenshots.filter((_, i) => i !== idx))
  }

  // 상품 FAQ 배열 조작
  function addFaq() {
    set('faqs', [...form.faqs, { question: '', answer: '' }])
  }
  function updateFaq(idx: number, key: 'question' | 'answer', value: string) {
    set('faqs', form.faqs.map((f, i) => (i === idx ? { ...f, [key]: value } : f)))
  }
  function removeFaq(idx: number) {
    set('faqs', form.faqs.filter((_, i) => i !== idx))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    // 저장 전 옵션 행 검증(서버 액션과 동일 규칙) — 어긋난 조합/중복을 저장 전에 차단
    const invalid = validateOptionRows(form.prices)
    if (invalid) {
      setError(invalid)
      return
    }
    setLoading(true)
    const result = await onSubmit(form)
    setLoading(false)
    if (result.error) {
      setError(result.error)
    } else {
      router.push('/admin/products')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* 기본 정보 */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-ink">기본 정보</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <ProductRow label="제품 이름 *" htmlFor="pf-name">
            <input id="pf-name"
              required
              value={form.name}
              onChange={handleNameChange}
              placeholder="예: 지니포스트"
              className={inputCls}
            />
          </ProductRow>

          <ProductRow label="Slug *" htmlFor="pf-slug">
            {/* Slug는 입력 길이가 짧아 콘텐츠 폭(320px)으로 제한 */}
            <input id="pf-slug"
              required
              value={form.slug}
              onChange={(e) => { setSlugManual(true); set('slug', e.target.value) }}
              placeholder="예: geniepost"
              className={`${inputCls} max-w-[320px]`}
            />
          </ProductRow>
        </div>

        <ProductRow label="태그라인" htmlFor="pf-tagline">
          <input id="pf-tagline"
            value={form.tagline}
            onChange={(e) => set('tagline', e.target.value)}
            placeholder="한 줄 소개 문구"
            className={inputCls}
          />
        </ProductRow>

        <ProductRow label="목록용 짧은 소개" htmlFor="pf-summary">
          {/* 목록 카드·홈 화면 전용 plain text. 비우면 목록에서 설명 미표시(상세 본문은 아래 '설명'의 리치 HTML을 사용) */}
          <textarea id="pf-summary"
            value={form.list_description}
            onChange={(e) => set('list_description', e.target.value)}
            rows={3}
            placeholder="상품 목록 카드·홈 화면에 표시될 짧은 소개"
            className={inputCls}
          />
          <p className="text-xs text-ink-faint mt-1">
            상품 목록 카드·홈 화면에 표시됩니다. 비우면 목록에서 설명이 표시되지 않습니다. (권장 80~150자, HTML 불가)
          </p>
        </ProductRow>

        <ProductRowGroup label="설명">
          {/* 편집 폭을 상세 표시 박스(max-w-4xl)와 맞춰 편집 화면이 실제 결과와 비슷하게 보이도록 제한 */}
          <RichTextEditor value={form.description} onChange={(html) => set('description', html)} maxWidthClass="max-w-4xl" ariaLabel="설명" />
          <p className="text-xs text-ink-faint mt-2">
            문서 편집기처럼 제목·굵게·밑줄·글자색·링크·이미지·목록을 사용할 수 있습니다. 이미지는 버튼으로 업로드 후
            선택하면 크기(소/중/대/원본)를 조절할 수 있고, 유튜브 URL은 공개 페이지에서 영상으로 표시됩니다.
          </p>
        </ProductRowGroup>

        <ProductRow label="카테고리" htmlFor="pf-category">
          <input id="pf-category"
            value={form.category_group}
            onChange={(e) => set('category_group', e.target.value)}
            placeholder="예: 행정, 투자, 마케팅 (공개 목록 분류·필터용, 자유 입력)"
            className={inputCls}
          />
        </ProductRow>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <ProductRow label="플랫폼 유형 *" htmlFor="pf-platform">
            <SelectField id="pf-platform"
              size="sm"
              required
              value={form.category}
              onChange={(e) => set('category', e.target.value)}
            >
              <option value="desktop">데스크톱</option>
              <option value="web">웹</option>
              <option value="chrome-extension">크롬 익스텐션</option>
            </SelectField>
          </ProductRow>

          <ProductRow label="상태" htmlFor="pf-status">
            <SelectField id="pf-status"
              size="sm"
              value={form.is_active ? 'true' : 'false'}
              onChange={(e) => set('is_active', e.target.value === 'true')}
            >
              <option value="true">활성</option>
              <option value="false">비활성</option>
            </SelectField>
          </ProductRow>
        </div>

        {/* Badge — 색상 선택 + 텍스트 입력 */}
        <ProductRow label="뱃지" htmlFor="pf-badge">
          <div className="space-y-2.5">
            {/* 색상 선택 — 손님이 보는 화면과 같은 뱃지 색(lib/products의 페이퍼 테마 공용 값)을 쓴다.
                예전에는 옛 어두운 테마 hex를 직접 적어 대비가 1.82~2.01:1로 읽기 어려웠고,
                실제 공개 화면과 색도 달라 미리보기 구실을 못 했다. */}
            <div className="flex items-center gap-2">
              {([
                { value: 'blue',   label: '파랑' },
                { value: 'green',  label: '초록' },
                { value: 'yellow', label: '노랑' },
              ] as const).map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => set('badge_color', c.value)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition-all ${
                    PRODUCT_BADGE_COLORS_PAPER[c.value] ?? PRODUCT_BADGE_COLORS_PAPER.blue
                  } ${
                    form.badge_color === c.value
                      ? 'ring-2 ring-mark/30'
                      : 'opacity-50 hover:opacity-80'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-current" />
                  {c.label}
                </button>
              ))}
            </div>
            {/* 텍스트 입력 */}
            <div className="flex items-center gap-2">
              <input id="pf-badge"
                value={form.badge_text}
                onChange={(e) => set('badge_text', e.target.value)}
                placeholder='예: 지금 사용 가능, 출시 예정, 베타 (비우면 뱃지 숨김)'
                maxLength={30}
                className={inputCls}
              />
              {form.badge_text && (
                <button
                  type="button"
                  onClick={() => set('badge_text', '')}
                  title="뱃지 문구 지우기"
                  aria-label="뱃지 문구 지우기"
                  className="shrink-0 p-2 text-ink-faint hover:text-danger transition-colors rounded-lg hover:bg-danger-soft"
                >
                  <X size={15} />
                </button>
              )}
            </div>
            {/* 미리보기 */}
            {form.badge_text && (
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs text-ink-faint">미리보기:</span>
                <span
                  className={`inline-flex items-center gap-1.5 border rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    PRODUCT_BADGE_COLORS_PAPER[form.badge_color] ?? PRODUCT_BADGE_COLORS_PAPER.blue
                  }`}
                >
                  <Sparkles size={11} />
                  {form.badge_text}
                </span>
              </div>
            )}
          </div>
        </ProductRow>

        {/* Logo — URL 입력 또는 파일 업로드 */}
        <ProductRow label="로고" htmlFor="pf-logo">
          <div className="space-y-2">
            {/* URL 입력 */}
            <div className="flex items-center gap-2">
              <input id="pf-logo"
                value={form.logo_url}
                onChange={handleLogoUrlChange}
                readOnly={logoMode === 'file'}
                placeholder={logoMode === 'file' ? '파일 업로드됨' : 'https://...'}
                className={
                  inputCls +
                  (logoMode === 'file' ? ' opacity-50 cursor-not-allowed select-none' : '')
                }
              />
              {logoMode && (
                <button
                  type="button"
                  onClick={clearLogo}
                  title="초기화"
                  aria-label="로고 초기화"
                  className="shrink-0 p-2 text-ink-faint hover:text-danger transition-colors rounded-lg hover:bg-danger-soft"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* 파일 업로드 버튼 */}
            <div className="flex items-center gap-3">
              <label
                className={`inline-flex items-center gap-2 text-xs px-3 py-2 rounded-lg border transition-colors ${
                  logoMode === 'url' || uploading
                    ? 'opacity-40 cursor-not-allowed border-rule text-ink-faint'
                    : 'cursor-pointer border-rule text-ink-soft hover:text-ink hover:border-mark/40'
                }`}
              >
                <Upload size={13} />
                {uploading ? '업로드 중...' : '파일 업로드'}
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="로고 파일 선택"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  className="hidden"
                  disabled={logoMode === 'url' || uploading}
                  onChange={handleLogoUpload}
                />
              </label>
              <span className="text-xs text-ink-faint">PNG · JPG · WEBP · SVG · 최대 2MB</span>
            </div>

            {/* 업로드 에러 */}
            {uploadError && (
              <p className="text-xs text-danger">{uploadError}</p>
            )}

            {/* 로고 미리보기 */}
            {form.logo_url && (
              <div className="flex items-center gap-3 pt-1">
                <Image
                  src={form.logo_url}
                  alt="로고 미리보기"
                  width={40}
                  height={40}
                  className="w-10 h-10 rounded-lg object-contain border border-rule bg-paper"
                />
                <span className="text-xs text-ink-faint truncate max-w-xs">{form.logo_url}</span>
              </div>
            )}
          </div>
        </ProductRow>

        <ProductRow label="매뉴얼 URL" htmlFor="pf-manual">
          <input id="pf-manual"
            value={form.manual_url}
            onChange={(e) => set('manual_url', e.target.value)}
            placeholder="https://..."
            className={inputCls}
          />
        </ProductRow>

        {/* 조달청 등록번호(054) — 조달 등록 상품만 입력. 둘 다 비면 공개 화면에 배지가 그려지지 않는다 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <ProductRow label="물품분류번호" htmlFor="pf-proc-class">
            <input id="pf-proc-class"
              value={form.procurement_class_number}
              onChange={(e) => set('procurement_class_number', e.target.value)}
              placeholder="예: 43232698"
              inputMode="numeric"
              // 형식은 막지 않되 길이만 제한 — 공백 없는 긴 값은 배지가 카드 밖으로 넘칠 수 있다
              maxLength={32}
              className={inputCls}
            />
            {hasNonDigit(form.procurement_class_number) && (
              <p className="text-xs text-ink-faint mt-1">숫자 외 문자가 있습니다. 저장은 되지만 확인해 주세요.</p>
            )}
          </ProductRow>

          <ProductRow label="물품식별번호" htmlFor="pf-proc-item">
            <input id="pf-proc-item"
              value={form.procurement_item_number}
              onChange={(e) => set('procurement_item_number', e.target.value)}
              placeholder="예: 26391406"
              inputMode="numeric"
              // 형식은 막지 않되 길이만 제한 — 공백 없는 긴 값은 배지가 카드 밖으로 넘칠 수 있다
              maxLength={32}
              className={inputCls}
            />
            {hasNonDigit(form.procurement_item_number) && (
              <p className="text-xs text-ink-faint mt-1">숫자 외 문자가 있습니다. 저장은 되지만 확인해 주세요.</p>
            )}
          </ProductRow>
        </div>
        <p className="text-xs text-ink-faint">
          조달청에 등록된 상품만 입력합니다. 두 칸이 모두 비어 있으면 공개 화면에 조달청 배지가 표시되지 않습니다.
        </p>
      </section>

      {/* 태그 (최대 5개) */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Tag size={14} className="text-mark" />
          <h2 className="text-sm font-semibold text-ink">태그</h2>
          <span className="text-xs text-ink-faint">— /product, /pricing 페이지에 표시 (최대 5개)</span>
        </div>
        {/* 칩 입력 — 입력 후 Enter로 추가(최대 5개). 5칸 고정 입력의 어색함 제거 */}
        <div>
          {form.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2.5">
              {form.tags.map((tag, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 text-xs text-ink border border-rule bg-paper rounded-full pl-3 pr-2 py-1">
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag(i)}
                    aria-label={`${tag} 태그 삭제`}
                    className="text-ink-faint hover:text-danger transition-colors"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {form.tags.length < 5 && (
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKey}
              onBlur={addTag}
              placeholder="태그 입력 후 Enter (최대 5개)"
              aria-label="태그 입력"
              maxLength={20}
              className={`${inputCls} max-w-[320px]`}
            />
          )}
        </div>
      </section>

      {/* Pricing 전용 기능 (최대 4개) */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="text-mark" />
          <h2 className="text-sm font-semibold text-ink">특징 (Pricing 전용)</h2>
          <span className="text-xs text-ink-faint">— /pricing 페이지에만 표시 (최대 4개)</span>
        </div>
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <input
              key={i}
              value={form.pricing_features[i] ?? ''}
              onChange={(e) => {
                const next = [...form.pricing_features]
                next[i] = e.target.value
                set('pricing_features', next.filter((t, idx) => t || idx < i))
              }}
              placeholder={`특징 ${i + 1} — 예: 쿼드 엔진 AI 생성: 4개의 프리미엄 AI 엔진으로 구동되는 고품질 콘텐츠.`}
              aria-label={`요금제 특징 ${i + 1}`}
              className={inputCls}
            />
          ))}
        </div>
      </section>

      {/* Product 전용 기능 (최대 12개, /product 확장 박스에 표시) */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LayoutGrid size={14} className="text-mark" />
            <h2 className="text-sm font-semibold text-ink">특징 (Product 전용)</h2>
            <span className="text-xs text-ink-faint">— /product 확장 박스에 표시 (최대 12개)</span>
          </div>
          {form.product_features.length < 12 && (
            <button
              type="button"
              onClick={() =>
                set('product_features', [
                  ...form.product_features,
                  { icon: '', image_url: '', title: '', description: '' },
                ])
              }
              className="flex items-center gap-1.5 text-xs text-mark hover:text-mark border border-mark/30 hover:border-mark/40 px-3 py-1.5 rounded-lg transition-colors"
            >
              <Plus size={13} /> 특징 추가
            </button>
          )}
        </div>

        {form.product_features.length === 0 && (
          <p className="text-xs text-ink-faint py-4 text-center">아직 추가된 특징이 없습니다. +를 눌러 추가하세요.</p>
        )}

        {/* 입력 폼: 3열 그리드 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {form.product_features.map((feat, idx) => (
            <div key={idx} className="relative p-4 bg-paper rounded-xl border border-rule space-y-3">
              <button
                type="button"
                onClick={() =>
                  set(
                    'product_features',
                    form.product_features.filter((_, i) => i !== idx),
                  )
                }
                title="기능 삭제"
                aria-label={`${idx + 1}번째 기능 삭제`}
                className="absolute top-2 right-2 p-1 text-ink-faint hover:text-danger transition-colors"
              >
                <Trash2 size={12} />
              </button>

              <input
                value={feat.icon}
                onChange={(e) => {
                  const next = [...form.product_features]
                  next[idx] = { ...next[idx], icon: e.target.value }
                  set('product_features', next)
                }}
                placeholder="Lucide: Cpu  |  Tabler: tb:Cpu  |  Radix: ri:Accessibility"
                aria-label={`${idx + 1}번째 기능 아이콘`}
                className={inputCls + ' text-xs'}
              />

              <FeatureImageUpload
                value={feat.image_url}
                onChange={(url) => {
                  const next = [...form.product_features]
                  next[idx] = { ...next[idx], image_url: url }
                  set('product_features', next)
                }}
              />

              <input
                value={feat.title}
                onChange={(e) => {
                  const next = [...form.product_features]
                  next[idx] = { ...next[idx], title: e.target.value }
                  set('product_features', next)
                }}
                placeholder="제목 *"
                aria-label={`${idx + 1}번째 기능 제목`}
                className={inputCls + ' text-xs'}
              />

              <textarea
                rows={2}
                value={feat.description}
                onChange={(e) => {
                  const next = [...form.product_features]
                  next[idx] = { ...next[idx], description: e.target.value }
                  set('product_features', next)
                }}
                placeholder="설명"
                aria-label={`${idx + 1}번째 기능 설명`}
                className={inputCls + ' text-xs resize-none'}
              />
            </div>
          ))}
        </div>
      </section>

      {/* 상세 페이지 콘텐츠 (/product/[slug]에 표시) */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <ImageIcon size={14} className="text-mark" />
          <h2 className="text-sm font-semibold text-ink">상세 페이지 콘텐츠</h2>
          <span className="text-xs text-ink-faint">— 상품 상세 페이지에 표시</span>
        </div>

        <ProductRowGroup label="대표 이미지">
          <FeatureImageUpload value={form.hero_image_url} onChange={(url) => set('hero_image_url', url)} />
        </ProductRowGroup>

        <ProductRowGroup label="스크린샷 (복수)">
          <div className="space-y-2">
            {form.screenshots.map((url, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <FeatureImageUpload value={url} onChange={(u) => updateScreenshot(i, u)} />
                </div>
                <button
                  type="button"
                  onClick={() => removeScreenshot(i)}
                  title="스크린샷 삭제"
                  aria-label={`${i + 1}번째 스크린샷 삭제`}
                  className="shrink-0 p-2 text-ink-faint hover:text-danger transition-colors rounded-lg hover:bg-danger-soft"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={addScreenshot}
              className="flex items-center gap-1.5 text-xs text-mark hover:text-mark border border-mark/30 hover:border-mark/40 px-3 py-1.5 rounded-lg transition-colors"
            >
              <Plus size={13} /> 스크린샷 추가
            </button>
          </div>
        </ProductRowGroup>

        <ProductRow label="시스템 요구사항" htmlFor="pf-sysreq">
          <textarea id="pf-sysreq"
            rows={4}
            value={form.system_requirements}
            onChange={(e) => set('system_requirements', e.target.value)}
            placeholder="예: Windows 10 이상 · RAM 4GB · 2GB 이상 저장 공간…"
            className={inputCls + ' resize-none'}
          />
        </ProductRow>

        <ProductRow label="버전정보 링크 (선택)" htmlFor="pf-changelog">
          <input id="pf-changelog"
            value={form.version_info_url}
            onChange={(e) => set('version_info_url', e.target.value)}
            placeholder="https://... (또는 /changelog)"
            className={inputCls}
          />
        </ProductRow>
      </section>

      {/* 상품 FAQ */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle size={14} className="text-mark" />
            <h2 className="text-sm font-semibold text-ink">상품 FAQ</h2>
            <span className="text-xs text-ink-faint">— 상세 페이지에 표시</span>
          </div>
          <button
            type="button"
            onClick={addFaq}
            className="flex items-center gap-1.5 text-xs text-mark hover:text-mark border border-mark/30 hover:border-mark/40 px-3 py-1.5 rounded-lg transition-colors"
          >
            <Plus size={13} /> FAQ 추가
          </button>
        </div>

        {form.faqs.length === 0 && (
          <p className="text-xs text-ink-faint py-2 text-center">아직 추가된 FAQ가 없습니다.</p>
        )}

        {form.faqs.map((faq, idx) => (
          <div key={idx} className="flex items-start gap-2 p-4 bg-paper rounded-xl border border-rule">
            <div className="flex-1 space-y-2 min-w-0">
              <input
                value={faq.question}
                onChange={(e) => updateFaq(idx, 'question', e.target.value)}
                placeholder="질문"
                aria-label={`${idx + 1}번째 FAQ 질문`}
                className={inputCls}
              />
              <textarea
                rows={2}
                value={faq.answer}
                onChange={(e) => updateFaq(idx, 'answer', e.target.value)}
                placeholder="답변"
                aria-label={`${idx + 1}번째 FAQ 답변`}
                className={inputCls + ' resize-none'}
              />
            </div>
            <button
              type="button"
              onClick={() => removeFaq(idx)}
              title="FAQ 삭제"
              aria-label={`${idx + 1}번째 FAQ 삭제`}
              className="mt-0.5 p-2 text-ink-faint hover:text-danger transition-colors rounded-lg hover:bg-danger-soft"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </section>

      {/* 옵션 · 가격 — 옵션 관련 설정을 한 곳에: ① 드롭다운 제목 + ② 옵션 목록(행별 가격·tier) */}
      <section className="border border-rule bg-paper-raised rounded-card p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">옵션 · 가격</h2>
          <p className="text-xs text-ink-faint mt-0.5">
            옵션 설정을 한 곳에 모았습니다. 옵션이 없는 상품이면 ①은 비우고 ②에 행 1개만 두세요.
          </p>
        </div>

        {/* ① 옵션 드롭다운 제목 (선택) — 고객이 고르는 "기준"의 이름 */}
        <div className="border border-rule rounded-xl p-4 space-y-3 bg-paper-shade">
          <div className="flex items-center gap-2">
            <LayoutGrid size={14} className="text-mark" />
            <span className="text-sm font-semibold text-ink">① 옵션 드롭다운 제목</span>
            <span className="text-xs text-ink-faint">고객이 고르는 &quot;기준&quot;의 이름 · 옵션 없으면 비움</span>
          </div>
          <p className="text-xs text-ink-faint">
            예) 축1 = 기간(월간/연간), 축2 = PC 개수(선택). 기준이 1개면 축2는 비웁니다.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ProductRow label="축1 제목" htmlFor="pf-axis1">
              <input id="pf-axis1"
                value={form.option_axis1_name}
                onChange={(e) => set('option_axis1_name', e.target.value)}
                placeholder="예: 기간 (월간/연간)"
                className={inputCls}
              />
            </ProductRow>
            <ProductRow label="축2 제목 (선택)" htmlFor="pf-axis2">
              <input id="pf-axis2"
                value={form.option_axis2_name}
                onChange={(e) => set('option_axis2_name', e.target.value)}
                placeholder="예: PC 개수 — 기준이 1개면 비움"
                className={inputCls}
              />
            </ProductRow>
          </div>
        </div>

        {/* ② 옵션 목록 — 표(1행=1옵션). 가격·순서·tier·Variant·URL을 한 화면에 비교 */}
        <OptionTable
          prices={form.prices}
          axis1Name={form.option_axis1_name}
          axis2Name={form.option_axis2_name}
          onAdd={addPrice}
          onUpdate={updatePrice}
          onRemove={removePrice}
        />
      </section>

      {/* 에러 & 제출 */}
      {error && (
        <p className="text-sm text-danger bg-danger-soft border border-danger/20 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={loading || uploading}
          className="flex-1 sm:flex-none bg-mark hover:brightness-95 disabled:opacity-50 text-white text-sm font-semibold px-5 py-3 sm:py-2.5 rounded-lg transition-colors"
        >
          {loading ? '저장 중...' : submitLabel}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="text-sm text-ink-faint hover:text-ink transition-colors px-4 py-2.5"
        >
          취소
        </button>
      </div>
    </form>
  )
}
