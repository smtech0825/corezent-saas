'use client'

/**
 * @컴포넌트: CtaEditor
 * @설명: 마지막 권유(CTA) 글자 편집기 + 아래 미리보기(2026-12-14 수정계획 5-10).
 *        미리보기는 공개 홈과 같은 CTASection을 입력값 그대로 그린다 — 저장 전에는 홈에 나오지 않는다.
 */

import { useState, useTransition } from 'react'
import SaveAndViewButton from '@/app/admin/content/_components/SaveAndViewButton'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import type { AdminActionResult } from '@/app/admin/_lib/adminActionResult'
import { CTA_DEFAULTS } from '@/lib/front-defaults'
import HomePreviewFrame from '@/app/admin/content/_components/HomePreviewFrame'
import CTASection from '@/components/sections/CTASection'

interface CtaData {
  eyebrow: string
  headline: string
  subtext: string
  btn1_text: string
  btn1_href: string
  btn2_text: string
  btn2_href: string
  footnote: string
}

interface Props {
  initial: CtaData
  onSave: (data: CtaData) => Promise<AdminActionResult>
}

export default function CtaEditor({ initial, onSave }: Props) {
  const [form, setForm] = useState<CtaData>(initial)
  const [isPending, startTransition] = useTransition()
  const [saved, setSaved] = useState(false)
  // '저장 후 보기' 버튼이 저장 중인 동안 기존 저장 버튼도 잠근다(이중 저장 방지)
  const [viewSaving, setViewSaving] = useState(false)

  function set(key: keyof CtaData, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setSaved(false)
  }

  function handleSave() {
    startTransition(async () => {
      // 실패해도 입력값은 그대로 두고 "저장됨" 표시만 켜지 않는다.
      const res = await runAdminAction('마지막 권유 저장', () => onSave(form))
      if (res.status !== 'ok') return
      setSaved(true)
    })
  }

  const inputCls =
    'w-full bg-paper border border-rule rounded-xl px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark focus:ring-1 focus:ring-mark/20 transition-colors'
  const labelCls = 'text-xs font-medium text-ink-soft'

  return (
    <>
    <div className="border border-rule bg-paper-raised rounded-card p-6">
    <div className="space-y-5">
      {isPending && <p className="text-xs text-mark">저장 중…</p>}
      {saved && !isPending && <p className="text-xs text-ok">저장되었습니다.</p>}

      <div className="space-y-1.5">
        <label htmlFor="cta-f1" className={labelCls}>작은 머리표 (큰 제목 위 한 줄)</label>
        <input id="cta-f1" value={form.eyebrow} onChange={(e) => set('eyebrow', e.target.value)} placeholder={CTA_DEFAULTS.eyebrow} className={inputCls} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="cta-f2" className={labelCls}>큰 제목</label>
        <input id="cta-f2" value={form.headline} onChange={(e) => set('headline', e.target.value)} placeholder={CTA_DEFAULTS.headline} className={inputCls} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="cta-f3" className={labelCls}>설명</label>
        <textarea id="cta-f3"
          value={form.subtext}
          onChange={(e) => set('subtext', e.target.value)}
          rows={3}
          className={`${inputCls} resize-none`}
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="cta-f4" className={labelCls}>첫 번째 버튼 글자</label>
          <input id="cta-f4" value={form.btn1_text} onChange={(e) => set('btn1_text', e.target.value)} placeholder={CTA_DEFAULTS.btn1_text} className={inputCls} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cta-f5" className={labelCls}>첫 번째 버튼 주소</label>
          <input id="cta-f5" value={form.btn1_href} onChange={(e) => set('btn1_href', e.target.value)} placeholder={CTA_DEFAULTS.btn1_href} className={inputCls} />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="cta-f6" className={labelCls}>두 번째 버튼 글자</label>
          <input id="cta-f6" value={form.btn2_text} onChange={(e) => set('btn2_text', e.target.value)} placeholder={CTA_DEFAULTS.btn2_text} className={inputCls} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cta-f7" className={labelCls}>두 번째 버튼 주소</label>
          <input id="cta-f7" value={form.btn2_href} onChange={(e) => set('btn2_href', e.target.value)} placeholder={CTA_DEFAULTS.btn2_href} className={inputCls} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="cta-f8" className={labelCls}>버튼 아래 작은 글</label>
        <input id="cta-f8" value={form.footnote} onChange={(e) => set('footnote', e.target.value)} placeholder={CTA_DEFAULTS.footnote} className={inputCls} />
      </div>

      <div className="flex flex-col sm:flex-row sm:justify-end gap-2.5 pt-2">
        {/* 저장 성공 시에만 홈(/)을 새 탭으로 — 기존 저장 버튼 동작은 그대로(버튼 추가일 뿐) */}
        <SaveAndViewButton
          url="/"
          label="마지막 권유 저장"
          disabled={isPending}
          onPendingChange={setViewSaving}
          onSave={async () => {
            const res = await onSave(form)
            if (res.status === 'ok') setSaved(true)
            return res
          }}
        />
        <button
          onClick={handleSave}
          disabled={isPending || viewSaving}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-mark hover:brightness-95 text-white font-semibold text-sm px-5 py-3 sm:py-2.5 rounded-xl transition-colors disabled:opacity-50"
        >
          마지막 권유 저장
        </button>
      </div>
    </div>
    </div>

    <HomePreviewFrame>
      <CTASection content={form} />
    </HomePreviewFrame>
    </>
  )
}
