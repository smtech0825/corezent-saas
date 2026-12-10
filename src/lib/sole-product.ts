import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * @파일: lib/sole-product.ts
 * @설명: "판매 중인 상품이 딱 하나인가"를 판정하는 단일 출처.
 *        /product(목록 → 상세로 보내기)·상품 상세(「제품 목록」 링크·빵부스러기)·sitemap(/product 제외)이
 *        같은 기준을 써야 한쪽만 어긋나지 않는다.
 *        ⚠️ 홈 대표 제품 설정(lib/home-featured.ts)과는 별개다 — 그 설정은 홈에만 영향을 준다.
 *        상품이 다시 둘 이상이 되면 자동으로 목록 화면으로 돌아간다(코드 수정 불필요).
 */

/**
 * @함수명: fetchSoleActiveProductSlug
 * @설명: 판매 중(is_active=true) 상품이 정확히 1개면 그 slug를 돌려줍니다.
 *        0개·2개 이상·조회 실패면 null — 부르는 쪽은 기존 목록 화면을 그대로 보여 준다.
 * @매개변수: client - 서버용 Supabase 클라이언트(호출처가 이미 만든 것을 재사용)
 * @반환값: 유일한 판매 중 상품의 slug 또는 null
 */
export async function fetchSoleActiveProductSlug(client: SupabaseClient): Promise<string | null> {
  try {
    // 2행까지만 읽으면 "1개인지"를 판정할 수 있다
    const { data, error } = await client.from('products').select('slug').eq('is_active', true).limit(2)
    if (error || !data || data.length !== 1) return null
    const slug = ((data[0].slug as string | null) ?? '').trim()
    return slug || null
  } catch {
    return null
  }
}
