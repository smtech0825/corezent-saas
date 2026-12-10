/**
 * @파일: changelog/page.tsx
 * @설명: 제품별 변경 이력 페이지 — 로그인 필수
 *        좌측: 상품 사이드바 | 우측: 버전 타임라인
 *        상품 고르기 목록에는 판매 중 상품만 올리고, 1개뿐이면 목록 자체를 숨긴다.
 *        판매 중지 상품도 주소(?product=slug)로는 그대로 열린다 — 이미 산 사람이
 *        대시보드 라이선스 화면의 링크로 내려받기를 찾아올 수 있어야 한다.
 */

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { Tag, ArrowLeft } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import ChecksumList from '@/components/common/ChecksumList'
import { PLATFORM_LABELS } from '@/lib/platforms'
import Image from 'next/image'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: '업데이트 내역',
  description: 'CoreZent 제품의 버전 기록과 릴리스 노트.',
}

interface Changelog {
  id: string
  version: string
  release_date: string
  is_latest: boolean
  download_urls: Record<string, string>
  checksums: Record<string, string>
  content: {
    new_features:     string[]
    improvements:     string[]
    bug_fixes:        string[]
    breaking_changes: string[]
  }
}

interface Product {
  id: string
  name: string
  slug: string
  logo_url: string | null
  is_active: boolean
  changelogs: Changelog[]
}

const CONTENT_SECTIONS = [
  { key: 'new_features'     as const, label: '새로운 기능',   badge: 'text-pen bg-pen/5 border-pen/40' },
  { key: 'improvements'     as const, label: '개선 사항',     badge: 'text-violet-700 bg-violet-50 border-violet-300' },
  { key: 'bug_fixes'        as const, label: '버그 수정',     badge: 'text-emerald-700 bg-emerald-50 border-emerald-300' },
  { key: 'breaking_changes' as const, label: '주요 변경',     badge: 'text-seal bg-seal/5 border-seal/40' },
]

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
    .select('id, product_id, version, release_date, is_latest, download_urls, checksums, content, products(id, name, slug, logo_url, is_active)')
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
        id: p.id, name: p.name, slug: p.slug, logo_url: p.logo_url, is_active: p.is_active === true, changelogs: [],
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
  // 고르기 목록 — 판매 중 상품만. 둘 이상일 때만 목록을 그린다(1개면 고를 것이 없다)
  const listedProducts = products.filter((p) => p.is_active)
  const showPicker = listedProducts.length > 1

  // 선택 — 주소로 고른 상품은 판매 중지여도 연다(이미 산 사람의 내려받기 경로). 기본은 판매 중 첫 상품
  const { product: selectedSlug } = await searchParams
  const fallbackProduct = listedProducts[0] ?? products[0]
  const selectedProduct = selectedSlug
    ? products.find((p) => p.slug === selectedSlug) ?? fallbackProduct
    : fallbackProduct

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
      {/* 목록이 없으면 본문 폭을 줄인다 — 6xl 그대로면 한 줄이 너무 길어 읽기 힘들다 */}
      <div className={`${showPicker ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-10 flex gap-8`}>

        {/* 사이드바 — 상품 목록(판매 중 상품이 둘 이상일 때만) */}
        {showPicker && (
        <aside className="w-56 shrink-0 hidden md:block">
          <p className="text-xs font-semibold text-ink-faint uppercase tracking-wider mb-4 px-2">제품</p>
          <nav className="space-y-1">
            {listedProducts.map((p) => {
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
        )}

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

          {/* 모바일 상품 선택(판매 중 상품이 둘 이상일 때만) */}
          {showPicker && (
          <div className="md:hidden mb-6">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {listedProducts.map((p) => {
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
          )}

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
                  {selectedProduct.changelogs.map((cl) => {
                    const hasAnyContent =
                      cl.content.new_features.length > 0 ||
                      cl.content.improvements.length > 0 ||
                      cl.content.bug_fixes.length > 0 ||
                      cl.content.breaking_changes.length > 0

                    const platforms = Object.entries(cl.download_urls).filter(([, url]) => url)

                    return (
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
                            <span className="text-sm text-ink-faint">
                              {new Date(cl.release_date).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul',
                                year: 'numeric', month: 'long', day: 'numeric',
                              })}
                            </span>
                          </div>

                          {/* 다운로드 링크 */}
                          {platforms.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-4">
                              {platforms.map(([platform, url]) => (
                                <a
                                  key={platform}
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-xs text-emerald-700 hover:text-emerald-800 border border-emerald-300 hover:border-emerald-500 px-3 py-2.5 rounded-md transition-colors min-h-[44px]"
                                >
                                  ↓ {PLATFORM_LABELS[platform] ?? platform}
                                </a>
                              ))}
                            </div>
                          )}

                          {/* 체크섬 — 등록된 값이 있을 때만 */}
                          <ChecksumList
                            checksums={cl.checksums}
                            downloadUrls={cl.download_urls}
                            className="mb-4"
                          />

                          {/* 변경 내용 */}
                          {hasAnyContent && (
                            <div className="bg-paper-raised border border-rule rounded-lg overflow-hidden divide-y divide-rule/60">
                              {CONTENT_SECTIONS.map(({ key, label, badge }) => {
                                const items = cl.content[key]
                                if (items.length === 0) return null
                                return (
                                  <div key={key} className="px-5 py-4">
                                    <span className={`inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full border mb-3 ${badge}`}>
                                      {label}
                                    </span>
                                    <ul className="space-y-1.5">
                                      {items.map((item, i) => (
                                        <li key={i} className="flex items-start gap-2 text-sm text-ink-soft">
                                          <span className="mt-1.5 w-1 h-1 rounded-full bg-ink-faint shrink-0" />
                                          {item}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )
                              })}
                            </div>
                          )}

                          {!hasAnyContent && (
                            <p className="text-sm text-ink-faint italic">이 버전의 릴리스 노트가 없습니다.</p>
                          )}
                        </div>
                      </div>
                    )
                  })}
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


