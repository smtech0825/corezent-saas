'use client'

/**
 * @파일: admin/content/guide/edit/GuideSectionEditor.tsx
 * @설명: 관리자 「사용 설명서」 — 장·절 하나 고치기. 원고 파일과 같은 모양으로 글을 고치고, 옆에서 사이트 모습을 바로 본다.
 *        이 부분의 그림은 바꾸거나 새로 넣을 수 있다(보관함에 바로 올리고, 저장할 때 원고에 붙는다).
 *        저장하면 원고 전체를 다시 검사한 뒤 새 판으로 넣는다(actions.saveGuideSection).
 *        미리보기 HTML은 관리자 자신의 글이라 정제하지 않는다(공개 화면은 lib/guide-doc.ts에서 정제).
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ImagePlus, RefreshCw } from 'lucide-react'
import { parseManuscript, GuideError, GUIDE_IMAGE_NAME_RE, type GuideImages } from '@/lib/guide-manuscript'
import type { GuideRenderBlock } from '@/lib/guide-doc'
import GuideBlockView from '@/app/guide/GuideBlockView'
import '@/app/guide/guide.css'
import { readPng, uploadGuideImage, guideImagePublicUrl } from '../guide-upload'
import { saveGuideSection } from '../actions'

const BTN = 'inline-flex items-center gap-1.5 cursor-pointer border border-rule hover:border-mark/40 text-ink-soft hover:text-ink font-semibold text-sm px-3 py-1.5 rounded-lg transition-colors'

type Props = {
  baseId: string
  index: number
  original: string
  images: GuideImages
  urls: Record<string, string>
}

/**
 * @컴포넌트: GuideSectionEditor
 * @매개변수: baseId - 지금 설명서 줄 id / index - 조각 순서 / original - 열 때의 글 / images·urls - 지금 그림 정보와 주소
 */
export default function GuideSectionEditor({ baseId, index, original, images, urls }: Props) {
  const router = useRouter()
  const area = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(original)
  const [added, setAdded] = useState<GuideImages>({})
  const [addedUrls, setAddedUrls] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const dirty = text !== original || Object.keys(added).length > 0

  // 저장 안 한 채 창을 닫으려 하면 묻는다
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // 미리보기 — 글을 칠 때마다가 아니라 잠깐 멈췄을 때 다시 그린다
  const deferred = useDeferredValue(text)
  const preview = useMemo(() => {
    try {
      const sizes = { ...images, ...added }
      const p = parseManuscript(deferred, sizes, { fragment: true })
      const src = (n: string) => addedUrls[n] ?? urls[n]
      const blocks = p.blocks.map((b): GuideRenderBlock =>
        b.type === 'figure' ? { ...b, images: b.images.map(({ name, w, h, zoom }) => ({ src: src(name), w, h, zoom })) } : b,
      )
      return { blocks, used: p.used, error: '' }
    } catch (err) {
      return { blocks: [], used: [], error: err instanceof GuideError ? err.message : '미리보기를 만들지 못했습니다.' }
    }
  }, [deferred, images, added, urls, addedUrls])

  /** 그림 파일 하나를 올려 이 화면의 그림 목록에 붙인다 */
  async function putImage(name: string, file: File) {
    const info = await readPng(file)
    const img = await uploadGuideImage(name, file, info, String(Date.now()))
    setAdded((a) => ({ ...a, [name]: img }))
    setAddedUrls((u) => ({ ...u, [name]: guideImagePublicUrl(img.path) }))
  }

  /** 「바꾸기」 — 같은 이름으로 그림만 바꾼다 */
  async function onReplace(name: string, file: File | undefined) {
    if (!file) return
    setError('')
    setBusy(`${name} 올리는 중…`)
    try {
      await putImage(name, file)
    } catch (err) {
      setError(err instanceof GuideError ? err.message : '그림을 올리지 못했습니다.')
    } finally {
      setBusy('')
    }
  }

  /** 「새 그림 넣기」 — 원고 그림 이름 모양의 파일만 받고, 새 그림 번호면 커서 자리에 그림 블록을 넣는다 */
  async function onAdd(list: FileList | null) {
    const files = Array.from(list ?? [])
    if (!files.length) return
    setError('')
    const wrong = files.filter((f) => !GUIDE_IMAGE_NAME_RE.test(f.name)).map((f) => f.name)
    if (wrong.length) {
      setError(`그림 파일 이름을 원고 모양으로 바꿔 주세요(예: 그림_06-12.png, 그림_06-12_2.png, 그림_06-12_확대.png) : ${wrong.join(', ')}`)
      return
    }
    try {
      const blocks: string[] = []
      for (const f of files) {
        setBusy(`${f.name} 올리는 중…`)
        await putImage(f.name, f)
        const base = f.name.match(/^그림_(\d{2}-\d{2})\.png$/)?.[1]
        if (base && !text.includes(f.name)) {
          blocks.push(`\n【그림 ${base}】 그림 제목을 넣으세요\n- 그림 파일 : ${f.name}\n- 번호 : ① \n`)
        }
      }
      if (blocks.length) {
        const pos = area.current?.selectionStart ?? text.length
        setText((t) => t.slice(0, pos) + blocks.join('') + t.slice(pos))
      } else {
        setError('그림을 올렸습니다. 그림 블록의 「- 그림 파일 : 」 줄(확대 그림은 「- 확대 그림 : 」 줄)에 파일 이름을 넣어 주세요.')
      }
    } catch (err) {
      setError(err instanceof GuideError ? err.message : '그림을 올리지 못했습니다.')
    } finally {
      setBusy('')
    }
  }

  /** 저장 — 원고 전체를 검사해 새 판으로 넣는다 */
  async function onSave() {
    setError('')
    setBusy('저장 중…')
    try {
      const res = await saveGuideSection(baseId, index, original, text, added)
      if (res.status !== 'ok') {
        setError(res.reason)
        return
      }
      router.replace(`/admin/content/guide/edit?s=${index}&saved=1`)
      router.refresh()
    } catch (err) {
      console.error('[guide] 저장 요청 실패:', err)
      setError('저장 요청을 보내지 못했습니다. 인터넷 연결과 로그인 상태를 확인한 뒤 다시 시도해 주세요.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-3 min-w-0">
          <label htmlFor="guide-text" className="block text-sm font-medium text-ink">글 (원고 파일과 같은 모양)</label>
          <textarea
            id="guide-text"
            ref={area}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            className="w-full min-h-[60vh] bg-paper border border-rule rounded-lg px-3 py-2 text-sm leading-relaxed text-ink focus:outline-none focus:border-mark"
          />
          <p className="text-xs text-ink-faint leading-relaxed">
            ## 장 · ### 절 · #### 기능 제목, **굵게**, 「- 」 목록, 「&gt; 💡」「&gt; ⚠️」 안내 상자, 【그림 06-11】 블록을 원고와 똑같이 씁니다.
          </p>

          {preview.used.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">이 부분의 그림</p>
              <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {preview.used.map((n) => (
                  <li key={n} className="border border-rule rounded-lg p-2 space-y-1.5 bg-paper">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 관리자 작은 미리보기라 원본 그대로 */}
                    <img src={addedUrls[n] ?? urls[n]} alt={n} className="w-full h-20 object-contain bg-paper-raised rounded" />
                    <p className="text-xs text-ink-soft break-all">{n}{added[n] && ' (새 그림)'}</p>
                    <label className={`${BTN} ${busy ? 'pointer-events-none opacity-50' : ''}`}>
                      <RefreshCw size={13} aria-hidden /> 바꾸기
                      <input type="file" accept=".png" className="sr-only" onChange={(e) => { void onReplace(n, e.target.files?.[0]); e.target.value = '' }} />
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className={`${BTN} ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            <ImagePlus size={15} aria-hidden /> 새 그림 넣기
            <input type="file" multiple accept=".png" className="sr-only" onChange={(e) => { void onAdd(e.target.files); e.target.value = '' }} />
          </label>
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium text-ink mb-2">사이트에 보일 모습</p>
          <div className="border border-rule rounded-lg bg-paper px-5 py-2 max-h-[80vh] overflow-y-auto">
            {preview.error ? (
              <p className="text-sm text-danger py-3">{preview.error}</p>
            ) : preview.blocks.length === 0 ? (
              <p className="text-sm text-ink-faint py-3">사이트에 나오는 글이 없습니다.</p>
            ) : (
              <article className="rich-content gd-article">
                {preview.blocks.map((b, i) => <GuideBlockView key={i} block={b} unoptimized />)}
              </article>
            )}
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-danger whitespace-pre-line" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-rule">
        <button
          type="button"
          onClick={onSave}
          disabled={!dirty || Boolean(busy)}
          className="text-sm bg-mark text-white font-semibold px-4 py-2 rounded-lg hover:brightness-95 disabled:opacity-50"
        >
          저장
        </button>
        <button
          type="button"
          onClick={() => { setText(original); setAdded({}); setAddedUrls({}); setError('') }}
          disabled={!dirty || Boolean(busy)}
          className={`${BTN} disabled:opacity-50`}
        >
          고친 것 취소
        </button>
        {busy && <span className="text-sm text-ink-soft" aria-live="polite">{busy}</span>}
      </div>
    </div>
  )
}
