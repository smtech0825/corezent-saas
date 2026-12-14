/**
 * @파일: lib/download-info.ts
 * @설명: 지니워크 최신판(번호·날짜·Windows 설치 파일 주소)과 시스템 요구사항을 읽는 공용 함수.
 *        다운로드 화면(/download)과 무료 체험 화면(/trial)이 같은 출처를 쓴다 — 하드코딩 금지.
 *        로그인 전 방문자도 판 번호·날짜는 봐야 하므로 서버 전용 admin 클라이언트로 읽고,
 *        파일 주소는 부르는 쪽이 로그인했을 때만 화면에 넣는다(대표님 결정 「설치 파일은 로그인 필요」).
 *        서버 전용 — 클라이언트에서 import 금지.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { DOWNLOAD_PRODUCT_SLUG } from '@/lib/products'

/** 최신판 정보 — 없으면 null(버튼 대신 준비 중 안내) */
export interface LatestRelease {
  version: string
  releaseDate: string
  windowsUrl: string
}

/**
 * @함수명: fetchDownloadInfo
 * @설명: 지니워크의 최신판과 시스템 요구사항을 읽습니다.
 *        한 제품에 '최신'이 둘 이상 켜진 옛 데이터가 있어도 출시일이 가장 늦은 것을 씁니다.
 *        조회가 실패해도 화면은 열려야 하므로 실패는 빈 값으로 흡수합니다.
 * @반환값: { release: 최신판 또는 null, requirements: 시스템 요구사항 글자 또는 null }
 */
export async function fetchDownloadInfo(): Promise<{ release: LatestRelease | null; requirements: string | null }> {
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
