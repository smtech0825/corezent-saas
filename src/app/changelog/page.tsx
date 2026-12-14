/**
 * @파일: changelog/page.tsx
 * @설명: 제품별 변경 이력 페이지 — 로그인 필수
 *        좌측: 상품 사이드바 | 우측: 버전 타임라인
 *        모든 판의 상세(변경 내용)는 눌러야 펼쳐진다 — 2026-12-14 수정계획 2-10 + 같은 날 대표님 지시
 *        「PC에서도 너무 길어, 상세 내용은 누르면 펼쳐지게」(40개가 다 펼쳐져 PC 약 21,800px였다).
 *        맨 위 판만 머리줄·내려받기 버튼을 그대로 보이고 변경 내용을 접는다(내려받기가 한 번 더 눌러야
 *        나오면 예전보다 불편해지므로). 나머지는 한 줄(판·날짜·변경 N건)로 접는다. 버전 몸통은 VersionBody.tsx
 */

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { Tag, ArrowLeft, ChevronRight } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import Image from 'next/image'
import VersionBody, { VersionDownloads, VersionNotes, changeCount, formatReleaseDate, type Changelog } from './VersionBody'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '업데이트 내역',
  description: 'CoreZent 제품의 버전 기록과 릴리스 노트.',
}

interface Product {
  id: string
  name: string
  slug: string
  logo_url: string | null
  changelogs: Changelog[]
}

/** 머리줄·내려받기를 펼쳐 두는 맨 위 판 수 — 변경 내용은 이 판도 접는다 */
const OPEN_COUNT = 1

export default async function ChangelogPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login?redirect=/changelog')

  // changelog가 있는 상품 목록 + 버전 조회
  const { data: raw } = await supabase
    .from('changelogs')
    .select('id, product_id, version, release_date, is_latest, download_urls, checksums, content, products(id, name, slug, logo_url)')
    .order('release_date', { ascending: false })
    // 같은 날 나온 판(예: v0.19.1·v0.19.2)은 판 이름 역순 — 날짜만으로는 순서가 정해지지 않는다
    .order('version', { ascending: false })

  // 상품별로 그룹화
  const productMap = new Map<string, Product>()
  ;(raw ?? []).forEach((row: any) => {
    const p = row.products
    if (!p) return
    if (!productMap.has(p.id)) {
      productMap.set(p.id, {
        id: p.id, name: p.name, slug: p.slug, logo_url: p.logo_url, changelogs: [],
      })
    }
    productMap.get(p.id)!.changelogs.push({
      id:            row.id,
      version:       row.version,
      release_date:  row.release_date,
      is_latest:     row.is_latest,
      download_urls: row.download_urls ?? {},
      checksums:     row.checksums ?? {},
      content: {
        new_features:     row.content?.new_features     ?? [],
        improvements:     row.content?.improvements     ?? [],
        bug_fixes:        row.content?.bug_fixes        ?? [],
        breaking_changes: row.content?.breaking_changes ?? [],
      },
    })
  })

  const products = [...productMap.values()]

  const { product: selectedSlug } = await searchParams
  const selectedProduct = selectedSlug
    ? products.find((p) => p.slug === selectedSlug) ?? products[0]
    : products[0]

  if (products.length === 0) {
    return (
      <div className="theme-paper min-h-screen bg-paper font-sans text-ink">
        <Navbar />
        <div className="flex items-center justify-center min-h-screen">
          <p className="text-ink-faint text-sm">아직 업데이트 내역이 없습니다.</p>
        </div>
        <Footer />
      </div>
    )
  }

  return (
    <div className="theme-paper min-h-screen bg-paper font-sans text-ink">
      <Navbar />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-10 flex gap-8">

        {/* 사이드바 — 상품 목록 */}
        <aside className="w-56 shrink-0 hidden md:block">
          <p className="text-xs font-semibold text-ink-faint uppercase tracking-wider mb-4 px-2">제품</p>
          <nav className="space-y-1">
            {products.map((p) => {
              const isActive = p.id === selectedProduct?.id
              return (
                <Link
                  key={p.id}
                  href={`/changelog?product=${p.slug}`}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-pen/5 text-ink border border-pen/40'
                      : 'text-ink-soft hover:text-ink hover:bg-paper-shade'
                  }`}
                >
                  {p.logo_url ? (
                    // 보이는 크기(24px)로 줄여 내려받는다 — 원본은 1MB가 넘는다
                    <Image src={p.logo_url} alt="" width={24} height={24} className="w-6 h-6 rounded-md object-contain shrink-0" />
                  ) : (
                    <div className="w-6 h-6 rounded-md bg-paper-shade flex items-center justify-center shrink-0">
                      <Tag size={11} className="text-ink-faint" />
                    </div>
                  )}
                  <span className="truncate font-medium">{p.name}</span>
                </Link>
              )
            })}
          </nav>
        </aside>

        {/* 메인 — 타임라인 */}
        <main className="flex-1 min-w-0">
          {/* 홈으로 돌아가기 */}
          <div className="mb-6">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-ink-faint hover:text-ink transition-colors"
            >
              <ArrowLeft size={14} />
              홈으로 돌아가기
            </Link>
          </div>

          {/* 모바일 상품 선택 */}
          <div className="md:hidden mb-6">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {products.map((p) => {
                const isActive = p.id === selectedProduct?.id
                return (
                  <Link
                    key={p.id}
                    href={`/changelog?product=${p.slug}`}
                    className={`shrink-0 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                      isActive
                        ? 'bg-pen/5 text-pen border-pen/40'
                        : 'text-ink-soft border-rule hover:text-ink'
                    }`}
                  >
                    {p.name}
                  </Link>
                )
              })}
            </div>
          </div>

          {selectedProduct && (
            <>
              <div className="mb-8">
                <h1 className="text-2xl font-serif font-black text-ink">{selectedProduct.name}</h1>
                <p className="text-sm text-ink-faint mt-1">릴리스 노트 및 버전 기록</p>
              </div>

              {/* 타임라인 */}
              <div className="relative">
                {/* 세로 줄 */}
                <div className="absolute left-[7px] top-2 bottom-0 w-px bg-rule" />

                <div className="space-y-10">
                  {/* 맨 위 판 — 머리줄·내려받기는 그대로, 변경 내용만 접는다 */}
                  {selectedProduct.changelogs.slice(0, OPEN_COUNT).map((cl) => (
                    <div key={cl.id} className="flex gap-6">
                      {/* 점 */}
                      <div className={`mt-1 w-3.5 h-3.5 rounded-full border-2 shrink-0 z-10 ${
                        cl.is_latest
                          ? 'bg-pen border-pen'
                          : 'bg-paper border-rule'
                      }`} />

                      {/* 카드 */}
                      <div className="flex-1 min-w-0 pb-2">
                        {/* 버전 헤더 */}
                        <div className="flex items-center gap-3 flex-wrap mb-4">
                          <span className="text-lg font-bold text-ink font-mono">{cl.version}</span>
                          {cl.is_latest && (
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-pen/5 text-pen border border-pen/40">
                              최신
                            </span>
                          )}
                          <span className="text-sm text-ink-faint">{formatReleaseDate(cl.release_date)}</span>
                        </div>
                        <VersionDownloads cl={cl} />
                        {changeCount(cl) > 0 ? (
                          <details className="group">
                            <summary className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-md text-sm text-ink-soft hover:text-ink">
                              <ChevronRight size={14} className="shrink-0 text-ink-faint transition-transform group-open:rotate-90" />
                              변경 내용 {changeCount(cl)}건
                            </summary>
                            <div className="pt-3">
                              <VersionNotes cl={cl} />
                            </div>
                          </details>
                        ) : (
                          <VersionNotes cl={cl} />
                        )}
                      </div>
                    </div>
                  ))}

                  {/* 나머지 — 한 줄씩 접어 두고, 누르면 같은 몸통이 펼쳐진다(브라우저 기본 <details>) */}
                  {selectedProduct.changelogs.length > OPEN_COUNT && (
                    <div className="space-y-3">
                      {selectedProduct.changelogs.slice(OPEN_COUNT).map((cl) => {
                        const n = changeCount(cl)
                        return (
                          <div key={cl.id} className="flex gap-6">
                            {/* 점 — 44px 줄의 글자 가운데에 맞춤(운영 화면에서 잼) */}
                            <div className="mt-4 w-3.5 h-3.5 rounded-full border-2 shrink-0 z-10 bg-paper border-rule" />
                            <details className="group flex-1 min-w-0">
                              <summary className="flex items-center gap-2 flex-wrap min-h-[44px] cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-md text-sm text-ink-soft hover:text-ink">
                                <ChevronRight size={14} className="shrink-0 text-ink-faint transition-transform group-open:rotate-90" />
                                <span className="font-mono font-bold text-ink">{cl.version}</span>
                                <span className="text-ink-faint">· {formatReleaseDate(cl.release_date)}</span>
                                {n > 0 && <span className="text-ink-faint">· 변경 {n}건</span>}
                              </summary>
                              <div className="pt-3 pb-2">
                                <VersionBody cl={cl} />
                              </div>
                            </details>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </main>
      </div>
      <Footer />
    </div>
  )
}


