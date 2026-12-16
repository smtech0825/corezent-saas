'use client'
/**
 * @파일: app/guide/GuideSearch.tsx
 * @설명: 설명서 페이지 안 검색 상자. 기능 이름이나 화면 글자로 찾으면 그 절로 건너뜁니다.
 *        찾을 글은 화면에 그려진 본문(#guide-article)에서 처음 검색할 때 한 번만 모은다(본문을 두 번 보내지 않음).
 *        띄어쓰기는 무시하고 찾는다(「계약서검토」로도 「계약서 검토」가 찾아짐).
 */
import { useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'

interface Entry {
  id: string
  title: string
  text: string
}

interface Hit {
  id: string
  title: string
  before: string
  match: string
  after: string
}

/**
 * @함수명: collectEntries
 * @설명: 본문을 번호 있는 제목(#주소가 있는 h2·h3·h4) 단위로 나눠 제목과 글을 모읍니다.
 * @반환값: 절 목록(문서 차례대로)
 */
function collectEntries(): Entry[] {
  const article = document.getElementById('guide-article')
  if (!article) return []
  const out: Entry[] = []
  let cur: Entry | null = null
  for (const el of Array.from(article.children)) {
    if (/^H[234]$/.test(el.tagName) && el.id) {
      const title = el.querySelector('.gd-h-text')?.textContent ?? el.textContent ?? ''
      cur = { id: el.id, title: title.trim(), text: '' }
      out.push(cur)
    } else if (cur) {
      cur.text += ' ' + (el.textContent ?? '')
    }
  }
  for (const e of out) e.text = e.text.replace(/\s+/g, ' ').trim()
  return out
}

/**
 * @함수명: buildPattern
 * @설명: 검색어 글자 사이에 띄어쓰기가 있어도 맞게 정규식을 만듭니다.
 * @매개변수: q - 검색어
 * @반환값: 정규식(검색어가 비면 null)
 */
function buildPattern(q: string): RegExp | null {
  const chars = Array.from(q.replace(/\s+/g, ''))
  if (!chars.length) return null
  return new RegExp(chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'i')
}

export default function GuideSearch({ onGo }: { onGo?: () => void }) {
  const [q, setQ] = useState('')
  const entries = useRef<Entry[] | null>(null)

  const hits = useMemo<Hit[]>(() => {
    const re = buildPattern(q)
    if (!re) return []
    entries.current ??= collectEntries()
    const inTitle: Hit[] = []
    const inText: Hit[] = []
    for (const e of entries.current) {
      const t = e.title.match(re)
      if (t) {
        inTitle.push({ id: e.id, title: e.title, before: '', match: '', after: '' })
        continue
      }
      const m = e.text.match(re)
      if (m && m.index !== undefined) {
        const s = Math.max(0, m.index - 20)
        inText.push({
          id: e.id,
          title: e.title,
          before: (s > 0 ? '…' : '') + e.text.slice(s, m.index),
          match: m[0],
          after: e.text.slice(m.index + m[0].length, m.index + m[0].length + 40) + '…',
        })
      }
    }
    return [...inTitle, ...inText].slice(0, 30)
  }, [q])

  /** 고른 절로 건너뛰고 주소창에 #주소를 남긴다(다른 곳에 붙여 쓸 수 있게) */
  const go = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' })
    history.replaceState(null, '', '#' + id)
    onGo?.()
  }

  return (
    <div className="relative">
      <label className="relative block">
        <span className="sr-only">설명서에서 찾기</span>
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hits[0]) go(hits[0].id)
            if (e.key === 'Escape') setQ('')
          }}
          placeholder="기능 이름, 화면 글자로 찾기"
          className="w-full min-h-[44px] rounded-md border border-rule bg-paper-raised pl-9 pr-9 text-base text-ink placeholder:text-ink-faint focus:border-pen focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ('')}
            aria-label="검색어 지우기"
            className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 text-ink-faint hover:text-ink"
          >
            <X size={16} />
          </button>
        )}
      </label>
      {q.trim() && (
        <div className="mt-2 rounded-md border border-rule bg-paper-raised" role="region" aria-live="polite">
          <p className="px-3 py-2 text-sm text-ink-faint border-b border-rule">
            {hits.length ? `${hits.length}곳 찾음` : '찾는 글이 없습니다'}
          </p>
          {hits.length > 0 && (
            <ul className="max-h-[50vh] overflow-y-auto divide-y divide-rule/60">
              {hits.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => go(h.id)}
                    className="block w-full px-3 py-2.5 text-left hover:bg-paper-shade focus-visible:bg-paper-shade"
                  >
                    <span className="block text-sm font-semibold text-ink">{h.title}</span>
                    {h.match && (
                      <span className="mt-0.5 block text-sm text-ink-soft break-all">
                        {h.before}
                        <mark className="bg-pen/15 text-ink rounded-sm">{h.match}</mark>
                        {h.after}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
