'use client'

/**
 * @컴포넌트: DownloadButton
 * @설명: Billing 페이지 구독 항목 다운로드 버튼
 *        - 플랫폼별 URL이 있으면 드롭다운, 단일이면 바로 이동
 *        - "New" 배지: last_downloaded_version ≠ latest changelog version
 *        - 클릭 시 last_downloaded_version 서버 액션으로 업데이트
 */

import { useState, useRef, useEffect } from 'react'
import { Download, ChevronDown, Loader2 } from 'lucide-react'
import { markDownloaded } from './download-actions'

const PLATFORM_LABELS: Record<string, string> = {
  windows:      'Windows',
  mac:          'macOS',
  linux:        'Linux',
  chrome_store: 'Chrome Store',
  web:          'Web',
}

interface Props {
  productId: string
  version: string
  downloadUrls: Record<string, string>   // { mac: "url", windows: "url", ... }
  isNew: boolean                          // last_downloaded_version ≠ latest version
  onDownloaded?: (productId: string) => void  // 부모에서 같은 상품 배지 동기화용
  /** 버튼 글자(기본 「다운로드」) — 대시보드 「내 프로그램」 상자는 「설치 파일 받기」 */
  label?: string
  /** 버튼 생김새(기본 작은 테두리 버튼) — 넘기면 이것으로 바꾼다 */
  className?: string
  /** 아이콘 크기(기본 11) */
  iconSize?: number
}

const DEFAULT_CLS = 'relative inline-flex items-center gap-1.5 text-xs text-mark hover:text-ink border border-mark/40 hover:border-mark/60 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50'

export default function DownloadButton({ productId, version, downloadUrls, isNew, onDownloaded, label = '다운로드', className = DEFAULT_CLS, iconSize = 11 }: Props) {
  const platforms = Object.entries(downloadUrls).filter(([, url]) => url)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(!isNew)
  const ref = useRef<HTMLDivElement>(null)

  // 드롭다운 바깥 클릭 시 닫기
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  if (platforms.length === 0) return null

  async function handleDownload(url: string) {
    setLoading(true)
    setOpen(false)
    // 버전 기록 (백그라운드)
    markDownloaded(productId, version).finally(() => {
      setLoading(false)
      setDone(true)
      onDownloaded?.(productId)
    })
    // 즉시 다운로드 URL 열기
    window.open(url, '_blank', 'noopener noreferrer')
  }

  // 플랫폼 1개 → 바로 버튼
  if (platforms.length === 1) {
    const [, url] = platforms[0]
    return (
      <button
        type="button"
        onClick={() => handleDownload(url)}
        disabled={loading}
        className={className}
      >
        {loading
          ? <Loader2 size={iconSize} className="animate-spin" />
          : <Download size={iconSize} />
        }
        {label}
        {!done && (
          <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-mark text-white text-[8px] font-bold flex items-center justify-center">
            N
          </span>
        )}
      </button>
    )
  }

  // 플랫폼 여러 개 → 드롭다운
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        disabled={loading}
        className={className}
      >
        {loading
          ? <Loader2 size={iconSize} className="animate-spin" />
          : <Download size={iconSize} />
        }
        {label}
        <ChevronDown size={10} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        {!done && (
          <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-mark text-white text-[8px] font-bold flex items-center justify-center">
            N
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-44 bg-paper-raised border border-rule rounded-xl shadow-lg z-20 overflow-hidden">
          <div className="px-3 py-2 border-b border-rule">
            <p className="text-[10px] text-ink-faint font-mono">{version}</p>
          </div>
          {platforms.map(([key, url]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleDownload(url)}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-xs text-ink-soft hover:text-ink hover:bg-paper-shade transition-colors text-left"
            >
              <Download size={11} className="text-mark shrink-0" />
              {PLATFORM_LABELS[key] ?? key}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
