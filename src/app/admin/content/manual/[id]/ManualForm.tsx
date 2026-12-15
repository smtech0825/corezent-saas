'use client'

/**
 * @컴포넌트: ManualForm
 * @설명: 사용 설명서 쪽 입력 — 장·제목·한 줄 설명·본문(그림 넣기 가능)·동영상 주소·주소·보이기.
 *        본문은 다른 관리자 화면과 같은 편집기(그림 올리기·크기 조절·표·유튜브). 저장하면 사이트에 바로 반영.
 *        새 쪽은 저장하면 그 쪽의 고치기 화면으로 넘어간다.
 */

import nextDynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ExternalLink } from 'lucide-react'
import SelectField from '@/components/common/SelectField'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import { saveManualPage, type ManualInput } from '../actions'

const RichTextEditor = nextDynamic(() => import('@/components/admin/RichTextEditor'), {
  ssr: false,
  loading: () => <div className="border border-rule rounded-lg bg-paper h-64 animate-pulse" aria-hidden />,
})

interface Props {
  id: string | null
  initial: ManualInput
  chapters: { key: string; label: string }[]
}

const INPUT = 'mt-1 w-full bg-paper border border-rule rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-mark'
const LABEL = 'block text-sm font-medium text-ink'
const HINT = 'mt-1 text-xs text-ink-faint'

export default function ManualForm({ id, initial, chapters }: Props) {
  const router = useRouter()
  const [v, setV] = useState<ManualInput>(initial)
  const [saved, setSaved] = useState<ManualInput>(initial)
  const [notice, setNotice] = useState('')
  const [isPending, startTransition] = useTransition()
  const set = <K extends keyof ManualInput>(k: K, val: ManualInput[K]) => { setV((p) => ({ ...p, [k]: val })); setNotice('') }
  const text = (k: 'title' | 'description' | 'video_url' | 'slug') => (e: { target: { value: string } }) => set(k, e.target.value)

  function handleSave() {
    if (!v.title.trim()) return
    startTransition(async () => {
      const res = await runAdminAction(id ? '쪽 저장' : '쪽 추가', () => saveManualPage(id, v))
      if (res.status !== 'ok') return
      if (!id && res.created) {
        router.replace(`/admin/content/manual/${res.created.id}`)
        return
      }
      setSaved(v)
      setNotice('저장했습니다.')
      router.refresh()
    })
  }

  const slugChanged = id !== null && saved.slug !== '' && v.slug.trim().toLowerCase() !== saved.slug
  const publicUrl = `/docs/${saved.slug}`

  return (
    <div className="space-y-5">
      <label className={LABEL}>
        장
        <div className="mt-1">
          <SelectField value={v.chapter} onChange={(e) => set('chapter', e.target.value)} size="sm">
            {chapters.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </SelectField>
        </div>
      </label>

      <label className={LABEL}>
        제목 <span className="text-danger">*</span>
        <input value={v.title} onChange={text('title')} className={INPUT} maxLength={100} placeholder="예: 지니워크 설치하기" />
      </label>

      <label className={LABEL}>
        한 줄 설명 (선택)
        <input value={v.description} onChange={text('description')} className={INPUT} maxLength={200} placeholder="제목 아래와 첫 화면 차례에 나오는 한 줄" />
      </label>

      <div>
        <p className={LABEL}>본문</p>
        <p className={HINT}>그림은 편집기의 그림 단추로 넣습니다. 「제목1」「제목2」로 쓴 제목은 오른쪽 「이 페이지」 목차에 나옵니다.</p>
        <div className="mt-2">
          <RichTextEditor value={v.body} onChange={(html) => set('body', html)} ariaLabel="본문" />
        </div>
      </div>

      <label className={LABEL}>
        동영상 주소 (선택)
        <input value={v.video_url} onChange={text('video_url')} className={INPUT} placeholder="https://youtu.be/…" inputMode="url" />
        <span className={`${HINT} block font-normal`}>유튜브 주소를 넣으면 이 쪽 맨 위에 영상이 나옵니다. 비우면 영상 칸이 없습니다.</span>
      </label>

      <label className={LABEL}>
        주소 {id ? <span className="text-danger">*</span> : '(선택)'}
        <div className="mt-1 flex items-center gap-1">
          <span className="text-sm text-ink-faint shrink-0">/docs/</span>
          <input value={v.slug} onChange={text('slug')} className={`${INPUT} mt-0`} maxLength={80} placeholder={id ? '' : '비우면 자동으로 만듭니다'} />
        </div>
        <span className={`${HINT} block font-normal`}>영어 소문자·숫자·붙임표(-)만 씁니다. 예: install-windows</span>
        {slugChanged && <span className="mt-1 block text-xs text-caution font-normal">주소를 바꾸면 예전 주소로는 열리지 않습니다.</span>}
      </label>

      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={v.is_visible} onChange={(e) => set('is_visible', e.target.checked)} className="accent-mark w-4 h-4" />
        사이트에 보이기
      </label>

      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-rule">
        <button
          onClick={handleSave}
          disabled={isPending || !v.title.trim()}
          className="text-sm bg-mark text-white font-semibold px-4 py-2 rounded-lg hover:brightness-95 disabled:opacity-50"
        >
          {isPending ? '저장 중…' : id ? '저장' : '쪽 추가'}
        </button>
        {notice && <span className="text-sm text-ok">{notice}</span>}
        {id && saved.is_visible && (
          <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink underline underline-offset-4">
            사이트에서 보기 <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </div>
    </div>
  )
}
