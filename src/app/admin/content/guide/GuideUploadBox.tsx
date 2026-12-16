'use client'

/**
 * @파일: admin/content/guide/GuideUploadBox.tsx
 * @설명: 관리자 「사용 설명서」 — 원고 올리기 칸. 원고(.md)와 그림(.png)을 고르면 먼저 원고를 검사해 보여 주고,
 *        「사이트 설명서 바꾸기」를 누르면 바뀐 그림만 보관함에 올린 뒤 원고 전체를 새 판으로 저장한다.
 *        그림을 안 고르면 지금 쓰는 그림을 이름으로 그대로 쓴다. 폴더째 골라도 된다(표시본 폴더 그림을 먼저 쓴다).
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, FolderOpen } from 'lucide-react'
import { parseManuscript, normalizeManuscript, GuideError, GUIDE_IMAGE_NAME_RE, type GuideImages } from '@/lib/guide-manuscript'
import { readPng, uploadGuideImage, type PngInfo } from './guide-upload'
import { publishGuide } from './actions'

type Picked = {
  mdName: string
  manuscript: string
  files: Record<string, { file: File; info: PngInfo }>
  used: string[]
  toUpload: string[]
  version: string
  chapters: number
  sections: number
}

const BTN = 'inline-flex items-center gap-1.5 cursor-pointer border border-rule hover:border-mark/40 text-ink-soft hover:text-ink font-semibold text-sm px-4 py-2 rounded-lg transition-colors'

/** 고른 파일이 폴더째일 때 경로(표시본 그림을 먼저 쓰려고) */
const relPath = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name

/**
 * @컴포넌트: GuideUploadBox
 * @매개변수: baseId - 지금 사이트 설명서 줄 id(없으면 null) / images - 지금 쓰는 그림 정보
 */
export default function GuideUploadBox({ baseId, images }: { baseId: string | null; images: GuideImages }) {
  const router = useRouter()
  const [picked, setPicked] = useState<Picked | null>(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [done, setDone] = useState('')
  const busy = Boolean(progress)

  /** 고른 파일을 나눠 원고를 검사한다(아직 아무것도 올리지 않는다) */
  async function onFiles(list: FileList | null) {
    setError('')
    setDone('')
    setPicked(null)
    const all = Array.from(list ?? [])
    if (!all.length) return
    try {
      const mds = await Promise.all(
        all.filter((f) => /\.md$/i.test(f.name)).map(async (f) => ({ f, t: normalizeManuscript(await f.text()) })),
      )
      const found = mds.filter(({ t }) => t.split('\n').includes('## 차례') && /\n## 원고 메모/.test(t))
      if (found.length !== 1) {
        throw new GuideError(found.length
          ? `원고 파일이 ${found.length}개입니다(${found.map(({ f }) => f.name).join(', ')}). 하나만 골라 주세요.`
          : '원고 파일(.md)을 찾지 못했습니다. 「## 차례」와 「## 원고 메모」가 있는 원고 파일을 함께 골라 주세요.')
      }
      const { f: mdFile, t: manuscript } = found[0]

      // 그림 : 원고 그림 이름 모양만 받는다. 같은 이름이 둘이면 표시본 폴더 것을 쓴다.
      const pngs: Record<string, File> = {}
      for (const f of all.filter((x) => GUIDE_IMAGE_NAME_RE.test(x.name))) {
        const prev = pngs[f.name]
        if (prev && relPath(prev).includes('/표시본/') === relPath(f).includes('/표시본/')) {
          throw new GuideError(`같은 이름의 그림이 두 개 있습니다 : ${f.name} — 표시본 폴더의 그림만 골라 주세요.`)
        }
        if (!prev || relPath(f).includes('/표시본/')) pngs[f.name] = f
      }
      const files: Picked['files'] = {}
      await Promise.all(Object.entries(pngs).map(async ([name, file]) => { files[name] = { file, info: await readPng(file) } }))

      const sizes = { ...images, ...Object.fromEntries(Object.entries(files).map(([n, v]) => [n, v.info])) }
      const parsed = parseManuscript(manuscript, sizes)
      setPicked({
        mdName: mdFile.name,
        manuscript,
        files,
        used: parsed.used,
        toUpload: parsed.used.filter((n) => files[n] && files[n].info.sha !== images[n]?.sha),
        version: parsed.version,
        chapters: parsed.toc.length,
        sections: parsed.toc.reduce((s, c) => s + c.children.length, 0),
      })
    } catch (err) {
      if (!(err instanceof GuideError)) console.error('[guide] 원고 읽기 실패:', err)
      setError(err instanceof GuideError ? err.message : '파일을 읽지 못했습니다. 다시 골라 주세요.')
    }
  }

  /** 바뀐 그림만 올리고 원고를 새 판으로 저장한다 */
  async function onPublish() {
    if (!picked) return
    setError('')
    const stamp = String(Date.now())
    const out: GuideImages = {}
    for (const n of picked.used) if (!picked.toUpload.includes(n)) out[n] = images[n]
    try {
      const queue = [...picked.toUpload]
      let count = 0
      setProgress(`그림 올리는 중 0 / ${queue.length}`)
      // 네 장씩 나란히 올린다
      const worker = async () => {
        for (let n = queue.shift(); n; n = queue.shift()) {
          const { file, info } = picked.files[n]
          out[n] = await uploadGuideImage(n, file, info, stamp)
          setProgress(`그림 올리는 중 ${++count} / ${picked.toUpload.length}`)
        }
      }
      await Promise.all([worker(), worker(), worker(), worker()])
      setProgress('원고 저장 중…')
      const res = await publishGuide(baseId, picked.manuscript, out)
      if (res.status !== 'ok') {
        setError(res.reason)
        return
      }
      setPicked(null)
      setDone(`사이트 설명서를 이 원고(기준 판 ${picked.version})로 바꿨습니다.`)
      router.refresh()
    } catch (err) {
      if (!(err instanceof GuideError)) console.error('[guide] 원고 올리기 실패:', err)
      setError(err instanceof GuideError ? err.message : '올리지 못했습니다. 인터넷 연결과 로그인 상태를 확인한 뒤 다시 시도해 주세요.')
    } finally {
      setProgress('')
    }
  }

  return (
    <section className="border border-rule bg-paper-raised rounded-card p-5 space-y-3">
      <h2 className="text-base font-bold text-ink">원고 올리기</h2>
      <p className="text-sm text-ink-soft leading-relaxed">
        원고 파일(.md)과 그림(.png)을 고르면 사이트 설명서 전체가 이 원고로 바뀝니다. 전달 묶음 폴더를 통째로 골라도 됩니다.
        그림을 바꾸지 않았으면 원고 파일만 골라도 됩니다.
      </p>
      <div className="flex flex-wrap gap-2">
        <label className={`${BTN} ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          <FolderOpen size={15} aria-hidden /> 폴더 고르기
          <input
            type="file"
            className="sr-only"
            ref={(el) => el?.setAttribute('webkitdirectory', '')}
            onChange={(e) => { void onFiles(e.target.files); e.target.value = '' }}
          />
        </label>
        <label className={`${BTN} ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          <Upload size={15} aria-hidden /> 파일 고르기
          <input
            type="file"
            multiple
            accept=".md,.png"
            className="sr-only"
            onChange={(e) => { void onFiles(e.target.files); e.target.value = '' }}
          />
        </label>
      </div>

      {error && <p className="text-sm text-danger whitespace-pre-line" role="alert">{error}</p>}

      {picked && (
        <div className="space-y-3 border-t border-rule pt-3">
          <p className="text-sm text-ink">
            {picked.mdName} · 기준 판 {picked.version} · 장 {picked.chapters} · 절 {picked.sections} · 그림 {picked.used.length}장
            (새로 올릴 그림 {picked.toUpload.length}장)
          </p>
          <p className="text-sm text-caution border border-caution/20 bg-caution-soft rounded-lg px-3 py-2 leading-relaxed">
            올리면 지금 사이트 설명서 전체가 이 원고로 바뀝니다. 관리자에서 고친 내용이 있었다면 먼저 「원고 내려받기」로 받아 이 원고에 합쳐 주세요.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onPublish}
              disabled={busy}
              className="text-sm bg-mark text-white font-semibold px-4 py-2 rounded-lg hover:brightness-95 disabled:opacity-50"
            >
              사이트 설명서 바꾸기
            </button>
            <button type="button" onClick={() => setPicked(null)} disabled={busy} className={BTN}>
              취소
            </button>
          </div>
        </div>
      )}

      {progress && <p className="text-sm text-ink-soft" aria-live="polite">{progress}</p>}
      {done && <p className="text-sm text-ok" aria-live="polite">{done}</p>}
    </section>
  )
}
