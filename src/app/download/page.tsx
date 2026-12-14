/**
 * @파일: app/download/page.tsx
 * @설명: 지니워크 다운로드 화면(2026-12-14 수정계획 2-5).
 *        화면은 로그인 없이 열리지만 설치 파일 받기 버튼은 로그인한 회원에게만 실제 파일 주소를 준다
 *        (대표님 결정 「설치 파일은 로그인 필요」). 로그인 전에는 같은 자리에 로그인 버튼이 나오고,
 *        로그인하면 이 화면으로 돌아온다(redirect=/download).
 *        파일 주소는 업데이트 내역과 같은 출처(changelogs 최신판 download_urls)에서 읽는다 — 하드코딩 금지.
 *        ⚠️ 체험 기간·횟수·제한 문구를 적지 말 것(lib/trial.ts 규칙).
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { Download, Monitor, KeyRound, BookOpen } from 'lucide-react'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import Section, { SectionHeader } from '@/components/ui/Section'
import Button from '@/components/ui/Button'
import TrialApplyButton from '@/components/common/TrialApplyButton'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildPageMetadata } from '@/lib/seo'
import { DOWNLOAD_PRODUCT_SLUG } from '@/lib/products'
import { JsonLd, breadcrumbJsonLd } from '@/lib/jsonld'

// 로그인 여부에 따라 버튼이 달라지므로 요청마다 그린다(캐시하면 남의 상태가 섞인다)
export const dynamic = 'force-dynamic'

export const metadata: Metadata = buildPageMetadata({
  path: '/download',
  title: '지니워크 다운로드',
  description:
    '지니워크 Windows용 설치 파일을 받는 곳입니다. 최신판 번호와 날짜, 시스템 요구사항, 설치 뒤 라이선스 키 넣는 방법을 한 화면에 모았습니다.',
})

const CARD = 'border border-rule bg-paper-raised rounded-xl p-5 sm:p-6'

/** 최신판 정보 — 없으면 null(버튼 대신 준비 중 안내) */
interface LatestRelease {
  version: string
  releaseDate: string
  windowsUrl: string
}

/**
 * @함수명: fetchDownloadInfo
 * @설명: 지니워크의 최신판(번호·날짜·Windows 파일 주소)과 시스템 요구사항을 읽습니다.
 *        로그인 전 방문자도 판 번호·날짜는 봐야 하므로 서버 전용 admin 클라이언트로 읽고,
 *        파일 주소는 부르는 쪽이 로그인했을 때만 화면에 넣습니다.
 *        한 제품에 '최신'이 둘 이상 켜진 옛 데이터가 있어도 출시일이 가장 늦은 것을 씁니다.
 *        조회가 실패해도 화면은 열려야 하므로 실패는 빈 값으로 흡수합니다.
 * @반환값: { release: 최신판 또는 null, requirements: 시스템 요구사항 글자 또는 null }
 */
async function fetchDownloadInfo(): Promise<{ release: LatestRelease | null; requirements: string | null }> {
  try {
    const db = createAdminClient()
    const { data: product } = await db
      .from('products')
      .select('id, system_requirements')
      .eq('slug', DOWNLOAD_PRODUCT_SLUG)
      .maybeSingle()
    if (!product) return { release: null, requirements: null }

    const { data: latest } = await db
      .from('changelogs')
      .select('version, release_date, download_urls')
      .eq('product_id', product.id)
      .eq('is_latest', true)
      .order('release_date', { ascending: false })
      .limit(1)
      .maybeSingle()

    const urls = (latest?.download_urls ?? {}) as Record<string, string>
    const windowsUrl = (urls.windows ?? '').trim()
    return {
      release: latest && windowsUrl
        ? { version: latest.version as string, releaseDate: latest.release_date as string, windowsUrl }
        : null,
      requirements: ((product.system_requirements as string | null) ?? '').trim() || null,
    }
  } catch {
    return { release: null, requirements: null }
  }
}

/**
 * @함수명: formatDate
 * @설명: 출시일을 한국 시간 기준 「2026년 12월 3일」로 씁니다(업데이트 내역과 같은 표기)
 * @매개변수: iso - release_date
 * @반환값: 날짜 글자
 */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric',
  })
}

export default async function DownloadPage() {
  const supabase = await createClient()
  const [{ data: { user } }, { release, requirements }] = await Promise.all([
    supabase.auth.getUser(),
    fetchDownloadInfo(),
  ])

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: '홈', path: '/' },
          { name: '다운로드', path: '/download' },
        ])}
      />
      <Navbar />

      <main className="flex-1">
        <Section width="text" className="pb-16 sm:pb-20">
          <SectionHeader
            label="다운로드"
            title="지니워크 다운로드"
            sub={release ? `최신판 ${release.version} · ${formatDate(release.releaseDate)}` : 'Windows PC용 프로그램입니다.'}
            headingLevel="h1"
          />

          <div className="space-y-4">
            {/* 휴대폰 안내 — 설치는 PC에서만 된다 */}
            <p className="md:hidden rounded-lg border border-caution/40 bg-caution/10 px-4 py-3 text-sm text-ink break-keep">
              지니워크는 Windows PC용 프로그램입니다. PC에서 이 화면을 열어 주세요.
            </p>

            {/* 설치 파일 받기 — 로그인 회원만 실제 파일 주소 */}
            <div className={`${CARD} text-center`}>
              {!release ? (
                <p className="text-base text-ink-soft break-keep">
                  지금은 받을 수 있는 설치 파일이 없습니다.{' '}
                  <Link href="/contact" className="text-mark underline underline-offset-4">문의하기</Link>로 알려 주세요.
                </p>
              ) : user ? (
                <>
                  <Button href={release.windowsUrl} external size="lg" className="w-full sm:w-auto">
                    <Download size={18} aria-hidden="true" />
                    Windows용 설치 파일 받기
                  </Button>
                  <p className="mt-3 text-sm text-ink-faint">
                    {/* GitHub 릴리스처럼 파일 주소면 바로 받아지고, 드라이브 같은 보기 주소면 새 창이 열린다 */}
                    {/\.(exe|msi|zip)(\?|$)/i.test(release.windowsUrl)
                      ? '누르면 설치 파일 내려받기가 시작됩니다.'
                      : '새 창에서 파일이 열립니다.'}
                  </p>
                </>
              ) : (
                <>
                  <Button href="/auth/login?redirect=/download" size="lg" className="w-full sm:w-auto">
                    로그인하고 설치 파일 받기
                  </Button>
                  <p className="mt-3 text-sm text-ink-soft break-keep">
                    설치 파일은 회원에게 드립니다. 계정이 없으시면{' '}
                    <Link href="/auth/register" className="text-mark underline underline-offset-4">회원가입</Link>
                    을 먼저 해 주세요.
                  </p>
                </>
              )}
            </div>

            {/* 설치 뒤 — 라이선스 키 */}
            <div className={CARD}>
              <h2 className="flex items-center gap-2 text-base font-bold text-ink mb-2">
                <KeyRound size={18} className="text-pen shrink-0" aria-hidden="true" />
                설치 뒤 라이선스 키가 필요합니다
              </h2>
              <p className="text-base text-ink-soft leading-relaxed break-keep">
                프로그램을 처음 열면 라이선스 키를 넣는 화면이 나옵니다. 구매하신 키는 대시보드 「라이선스」에서
                볼 수 있습니다.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <TrialApplyButton placement="download" />
                <Button href="/pricing" variant="ghost" size="md">요금 보기</Button>
              </div>
            </div>

            {/* 시스템 요구사항 — 관리자가 제품에 적은 값 그대로 */}
            {requirements && (
              <div className={CARD}>
                <h2 className="flex items-center gap-2 text-base font-bold text-ink mb-2">
                  <Monitor size={18} className="text-pen shrink-0" aria-hidden="true" />
                  시스템 요구사항
                </h2>
                <p className="text-base text-ink-soft leading-relaxed whitespace-pre-line">{requirements}</p>
              </div>
            )}

            {/* 사용 설명서 */}
            <div className={CARD}>
              <h2 className="flex items-center gap-2 text-base font-bold text-ink mb-2">
                <BookOpen size={18} className="text-pen shrink-0" aria-hidden="true" />
                설치와 사용 방법
              </h2>
              <p className="text-base text-ink-soft leading-relaxed break-keep">
                설치 순서와 AI 키 등록 방법은{' '}
                <Link href="/docs" className="text-mark underline underline-offset-4">사용 설명서</Link>에 있습니다.
              </p>
            </div>
          </div>
        </Section>
      </main>

      <Footer />
    </div>
  )
}
