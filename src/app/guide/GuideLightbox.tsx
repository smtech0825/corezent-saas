'use client'
/**
 * @파일: app/guide/GuideLightbox.tsx
 * @설명: 설명서 그림을 누르면 크게 보여 줍니다. 그림은 원본 PNG 주소로 감싼 링크(a.gd-zoom)라
 *        자바스크립트가 없어도 원본이 열리고, 있으면 이 창으로 띄운다.
 *        - 처음엔 화면에 맞춰 보이고, 그림을 한 번 더 누르면 원래 크기(휴대폰에서는 밀어서 보기).
 *        - Esc·닫기 단추·바깥 누르기로 닫는다. 닫으면 누른 그림으로 초점이 돌아간다.
 */
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

export default function GuideLightbox() {
  const [img, setImg] = useState<{ src: string; alt: string } | null>(null)
  const [fit, setFit] = useState(true)
  const closeRef = useRef<HTMLButtonElement>(null)

  // 본문의 그림 링크 누름을 한 곳에서 받는다(그림 121장에 하나씩 달지 않음)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a.gd-zoom')
      if (!(a instanceof HTMLAnchorElement)) return
      e.preventDefault()
      setFit(true)
      setImg({ src: a.getAttribute('href') ?? '', alt: a.querySelector('img')?.alt ?? '' })
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  // 열려 있는 동안: 뒤 화면 스크롤 막기 · Esc로 닫기 · 닫으면 초점 되돌리기
  useEffect(() => {
    if (!img) return
    const back = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setImg(null)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', onKey)
      back?.focus()
    }
  }, [img])

  if (!img) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="그림 크게 보기"
      onClick={() => setImg(null)}
      className={`fixed inset-0 z-[100] bg-black/85 p-3 sm:p-6 ${fit ? 'flex items-center justify-center' : 'overflow-auto'}`}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={() => setImg(null)}
        aria-label="닫기"
        className="fixed right-3 top-3 z-10 rounded-full bg-white/90 p-2.5 text-ink shadow hover:bg-white"
      >
        <X size={20} />
      </button>
      {/* 원본 PNG를 그대로 띄운다(이미 줄인 그림보다 글자가 또렷함) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={img.src}
        alt={img.alt}
        onClick={(e) => {
          e.stopPropagation()
          setFit((v) => !v)
        }}
        className={`rounded-md bg-white ${fit ? 'max-h-full max-w-full object-contain cursor-zoom-in' : 'max-w-none cursor-zoom-out'}`}
      />
    </div>
  )
}
