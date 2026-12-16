'use client'
/**
 * @파일: app/guide/GuideNav.tsx
 * @설명: 설명서 페이지 목차. PC는 왼쪽에 붙어 따라오고, 휴대폰은 메뉴 아래 「목차」 줄을 눌러 펼친다.
 *        - 장(1~8)과 절(1-1 등). 6장 기능 묶음 8개는 접고 펼 수 있다(지금 읽는 곳이 든 묶음은 저절로 펼침).
 *        - 지금 읽는 절을 목차에 표시한다(화면 위쪽을 지난 마지막 제목).
 *        - 검색 상자(GuideSearch)를 목차 위에 둔다.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, ListTree } from 'lucide-react'
import GuideSearch from './GuideSearch'

export interface TocItem {
  id: string
  title: string
  star: boolean
  children: TocItem[]
}

/**
 * @함수명: flatten
 * @설명: 목차를 문서 차례대로 한 줄로 폅니다.
 * @매개변수: items - 목차
 * @반환값: 모든 항목(장·절·기능)
 */
function flatten(items: TocItem[]): TocItem[] {
  return items.flatMap((i) => [i, ...flatten(i.children)])
}

/**
 * @함수명: useActiveId
 * @설명: 화면 위쪽(메뉴 바로 아래)을 지난 마지막 제목의 주소를 돌려줍니다. 스크롤할 때마다 한 프레임에 한 번만 잰다.
 * @매개변수: ids - 문서 차례대로 놓인 주소들
 * @반환값: 지금 읽는 절의 주소(맨 위면 null)
 */
function useActiveId(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e)
    let raf = 0
    const measure = () => {
      raf = 0
      const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0
      const line = navH + (window.innerWidth >= 1024 ? 32 : 88)
      let cur: string | null = null
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) cur = el.id
        else break
      }
      setActive(cur)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [ids])
  return active
}

/**
 * @함수명: TocList
 * @설명: 목차 본체(PC 왼쪽·휴대폰 펼침에서 함께 씀).
 * @매개변수: toc - 목차, active - 지금 읽는 주소, open - 펼친 6장 묶음, onToggle - 묶음 접기·펴기, onGo - 항목을 눌렀을 때
 */
function TocList({
  toc,
  active,
  open,
  onToggle,
  onGo,
}: {
  toc: TocItem[]
  active: string | null
  open: Set<string>
  onToggle: (id: string) => void
  onGo?: () => void
}) {
  const link = (item: TocItem, cls: string) => (
    <a
      href={`#${item.id}`}
      onClick={onGo}
      aria-current={active === item.id ? 'location' : undefined}
      className={`block flex-1 min-w-0 rounded-md px-2 py-1.5 transition-colors ${cls} ${
        active === item.id ? 'bg-pen/10 text-pen font-semibold' : 'hover:bg-paper-shade hover:text-ink'
      }`}
    >
      {item.title}
      {item.star && (
        <span className="ml-1.5 inline-block rounded-full border border-seal px-1.5 text-xs font-bold leading-5 text-seal">
          ★주력
        </span>
      )}
    </a>
  )

  return (
    <ol className="space-y-3 text-[0.9375rem] leading-snug">
      {toc.map((ch) => (
        <li key={ch.id}>
          {link(ch, 'font-bold text-ink')}
          <ol className="mt-1 space-y-0.5 border-l border-rule ml-2 pl-2">
            {ch.children.map((sec) =>
              sec.children.length === 0 ? (
                <li key={sec.id}>{link(sec, 'text-ink-soft')}</li>
              ) : (
                <li key={sec.id}>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onToggle(sec.id)}
                      aria-expanded={open.has(sec.id)}
                      aria-controls={`toc-${sec.id}`}
                      aria-label={`${sec.title} ${open.has(sec.id) ? '접기' : '펼치기'}`}
                      className="shrink-0 rounded-md p-1.5 text-ink-faint hover:bg-paper-shade hover:text-ink"
                    >
                      <ChevronRight size={14} className={`transition-transform ${open.has(sec.id) ? 'rotate-90' : ''}`} />
                    </button>
                    {link(sec, 'text-ink-soft font-medium')}
                  </div>
                  {open.has(sec.id) && (
                    <ol id={`toc-${sec.id}`} className="ml-7 mt-0.5 space-y-0.5">
                      {sec.children.map((fn) => (
                        <li key={fn.id}>{link(fn, 'text-ink-soft text-sm')}</li>
                      ))}
                    </ol>
                  )}
                </li>
              ),
            )}
          </ol>
        </li>
      ))}
    </ol>
  )
}

export default function GuideNav({ toc }: { toc: TocItem[] }) {
  const all = useMemo(() => flatten(toc), [toc])
  const ids = useMemo(() => all.map((i) => i.id), [all])
  const active = useActiveId(ids)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [mobileOpen, setMobileOpen] = useState(false)
  const asideRef = useRef<HTMLElement>(null)

  // 지금 읽는 곳이 6장 기능이면 그 묶음을 펼친다(사용자가 접은 다른 묶음은 그대로)
  useEffect(() => {
    if (!active || active.split('-').length !== 3) return
    const group = active.split('-').slice(0, 2).join('-')
    setOpen((prev) => (prev.has(group) ? prev : new Set(prev).add(group)))
  }, [active])

  // PC 목차가 길어도 지금 읽는 항목이 목차 상자 안에 보이게
  useEffect(() => {
    const box = asideRef.current
    const el = box?.querySelector<HTMLElement>('[aria-current="location"]')
    if (!box || !el) return
    const r = el.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - b.height / 3
  }, [active, open])

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const current = all.find((i) => i.id === active)

  return (
    <>
      {/* PC — 왼쪽 목차(따라옴) */}
      {/* 검색 상자는 늘 위에 두고, 목차만 그 아래에서 따로 넘긴다(어디를 읽든 검색 상자가 보이게) */}
      <aside className="hidden lg:block lg:col-start-1 lg:row-start-1 lg:row-span-2">
        <div
          className="sticky flex flex-col pt-10 pb-4"
          style={{ top: 'var(--nav-h, 0px)', maxHeight: 'calc(100vh - var(--nav-h, 0px))' }}
        >
          <div className="shrink-0 pr-2">
            <GuideSearch />
          </div>
          <nav ref={asideRef} aria-label="설명서 목차" className="mt-5 min-h-0 flex-1 overflow-y-auto pr-2">
            <TocList toc={toc} active={active} open={open} onToggle={toggle} />
          </nav>
        </div>
      </aside>

      {/* 휴대폰 — 메뉴 아래 「목차」 줄 */}
      <div className="lg:hidden sticky z-30 -mx-4 sm:-mx-6" style={{ top: 'var(--nav-h, 0px)' }}>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-controls="guide-mobile-toc"
          className="flex w-full items-center gap-2 border-y border-rule bg-paper/95 px-4 sm:px-6 min-h-[48px] text-left text-base backdrop-blur-sm"
        >
          <ListTree size={18} className="shrink-0 text-pen" aria-hidden />
          <span className="shrink-0 font-semibold text-ink">목차</span>
          <span className="min-w-0 truncate text-ink-soft">{current?.title ?? ''}</span>
          <ChevronRight size={16} className={`ml-auto shrink-0 text-ink-faint transition-transform ${mobileOpen ? '-rotate-90' : 'rotate-90'}`} />
        </button>
        {mobileOpen && (
          <div
            id="guide-mobile-toc"
            className="absolute inset-x-0 top-full max-h-[70vh] overflow-y-auto border-b border-rule bg-paper-raised px-4 sm:px-6 py-4 shadow-lg"
          >
            <GuideSearch onGo={() => setMobileOpen(false)} />
            <nav aria-label="설명서 목차" className="mt-4">
              <TocList toc={toc} active={active} open={open} onToggle={toggle} onGo={() => setMobileOpen(false)} />
            </nav>
          </div>
        )}
      </div>
    </>
  )
}
