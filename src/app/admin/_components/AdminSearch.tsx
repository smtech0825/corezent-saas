'use client'

/**
 * @컴포넌트: AdminSearch
 * @설명: 관리자 머리 줄의 [검색] 버튼과 검색 창(2026-12-14 수정계획 5-11).
 *        Ctrl+K(맥은 ⌘K)나 버튼으로 열고, 입력이 멈추면(0.25초) 서버 검색(adminGlobalSearch)을 부른다.
 *        검색어는 요청 본문으로만 보낸다(주소·방문 기록에 남지 않음). 키는 서버가 앞 8자만 돌려준다.
 *        ↑↓로 고르고 Enter로 연다. Esc·바깥 클릭은 닫기만 한다. 닫으면 열기 전 초점으로 돌아간다.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search, Loader2 } from 'lucide-react'
import { adminGlobalSearch, type SearchGroup } from '../_lib/global-search'

export default function AdminSearch() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [groups, setGroups] = useState<SearchGroup[]>([])
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [errorText, setErrorText] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const prevFocus = useRef<HTMLElement | null>(null)
  const seq = useRef(0)

  const items = groups.flatMap((g) => g.items)

  const close = useCallback(() => {
    setOpen(false)
    prevFocus.current?.focus?.()
  }, [])

  // Ctrl+K / ⌘K — 어느 관리자 화면에서든 연다
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!open) {
          prevFocus.current = document.activeElement as HTMLElement | null
          setOpen(true)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // 열리면 입력칸에 초점, 지난 검색어는 전체 선택(바로 새로 칠 수 있게)
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.select(), 0)
  }, [open])

  // 입력이 멈추면 검색 — 늦게 온 옛 응답은 버린다(seq)
  useEffect(() => {
    if (!open) return
    const text = q.trim()
    if (text.length < 2) { setGroups([]); setState('idle'); return }
    const my = ++seq.current
    setState('loading')
    const t = setTimeout(async () => {
      try {
        const res = await adminGlobalSearch(text)
        if (my !== seq.current) return
        if (!res.ok) { setErrorText(res.reason); setState('error'); return }
        setGroups(res.groups)
        setActive(0)
        setState('done')
      } catch {
        if (my !== seq.current) return
        setErrorText('검색하지 못했습니다. 잠시 후 다시 시도해 주세요.')
        setState('error')
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q, open])

  /** 창 안 키 처리 — ↑↓ 고르기, Enter 열기, Esc 닫기, Tab은 창 안에서만 돈다 */
  function onPanelKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return }
    if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); setActive((a) => (a + 1) % items.length); return }
    if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length); return }
    if (e.key === 'Enter' && document.activeElement === inputRef.current && items[active]) {
      e.preventDefault()
      setOpen(false)
      router.push(items[active].href)
      return
    }
    if (e.key === 'Tab' && panelRef.current) {
      const f = [...panelRef.current.querySelectorAll<HTMLElement>('input, a[href]')]
      if (!f.length) return
      const i = f.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus() }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() }
    }
  }

  let n = -1
  return (
    <>
      <button
        type="button"
        onClick={() => { prevFocus.current = document.activeElement as HTMLElement | null; setOpen(true) }}
        aria-label="관리자 전체 검색 (Ctrl+K)"
        className="flex items-center gap-2 text-ink-soft hover:text-ink p-3 lg:p-0 lg:w-72 lg:border lg:border-rule lg:rounded-lg lg:px-3 lg:py-2 lg:bg-paper-raised lg:hover:border-mark/40 transition-colors"
      >
        <Search size={18} className="lg:w-4 lg:h-4" aria-hidden />
        <span className="hidden lg:inline flex-1 text-left text-sm text-ink-faint">검색</span>
        <kbd className="hidden lg:inline text-[11px] border border-rule rounded px-1.5 py-0.5 text-ink-faint font-sans">Ctrl K</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50" onKeyDown={onPanelKey}>
          <div className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={close} />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="관리자 전체 검색"
            className="relative mx-auto mt-[8vh] w-[calc(100%-2rem)] max-w-2xl bg-paper-raised border border-rule rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center gap-2 px-4 py-3 border-b border-rule">
              {state === 'loading' ? <Loader2 size={16} className="animate-spin text-ink-faint" aria-hidden /> : <Search size={16} className="text-ink-faint" aria-hidden />}
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="회원 이름·메일, 주문번호, 키, 기관명, 문의 제목"
                aria-label="검색어"
                className="flex-1 bg-transparent text-base text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <kbd className="text-[11px] border border-rule rounded px-1.5 py-0.5 text-ink-faint font-sans">Esc</kbd>
            </div>

            <div className="max-h-[60vh] overflow-auto px-2 py-1 divide-y divide-rule" aria-live="polite">
              {q.trim().length < 2 ? (
                <p className="px-3 py-6 text-sm text-ink-faint text-center">두 글자 이상 입력하세요.</p>
              ) : state === 'error' ? (
                <p className="px-3 py-6 text-sm text-danger text-center">{errorText}</p>
              ) : state === 'done' && groups.length === 0 ? (
                <p className="px-3 py-6 text-sm text-ink-faint text-center">찾은 것이 없습니다.</p>
              ) : (
                groups.map((g) => (
                  <div key={g.key} className="py-2">
                    <p className="px-3 pb-1 text-xs font-semibold text-ink-soft">
                      {g.title} {!g.failed && <span className="text-ink-faint font-normal">{g.items.length}</span>}
                    </p>
                    {g.failed && <p className="px-3 py-1 text-xs text-caution">이 묶음은 불러오지 못했습니다.</p>}
                    {g.items.map((it) => {
                      n += 1
                      const idx = n
                      return (
                        <Link
                          key={`${g.key}-${it.href}-${idx}`}
                          href={it.href}
                          onClick={() => setOpen(false)}
                          onMouseEnter={() => setActive(idx)}
                          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg ${idx === active ? 'bg-paper-shade' : ''}`}
                        >
                          <span className="text-sm text-ink truncate">{it.title}</span>
                          <span className="text-xs text-ink-faint shrink-0">{it.meta}</span>
                        </Link>
                      )
                    })}
                  </div>
                ))
              )}
            </div>

            <p className="hidden sm:block px-4 py-2 border-t border-rule text-xs text-ink-faint">
              ↑↓ 고르기 · Enter 열기 · 묶음마다 최대 5개 · 키는 앞 8자만
            </p>
          </div>
        </div>
      )}
    </>
  )
}
