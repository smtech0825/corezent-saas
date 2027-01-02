/**
 * @컴포넌트: Footer
 * @설명: 사이트 하단 푸터 — 공문서 결문(結文) 스타일.
 *        DB의 footer_info를 fetch해 whitespace-pre-wrap으로 출력하고,
 *        문서가 끝나는 자리에 "끝." 표기를 남긴다.
 */

import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import LoginOnly from '@/components/LoginOnly'

// loginOnly: true면 로그인한 뒤에만 보인다(2026-12-16 대표님 — 맨 위 메뉴와 같은 기준)
const footerLinks: Record<string, { label: string; href: string; loginOnly?: boolean }[]> = {
  제품: [
    { label: '요금', href: '/pricing' },
    { label: '다운로드', href: '/download' }, // 2026-12-14 수정계획 2-5
  ],
  회사: [
    { label: '회사소개', href: '/about' },
  ],
  자료: [
    // 새 웹 설명서(2026-12-16 대표님). PDF는 그 화면 맨 위 「사용설명서.pdf」로 연다. /docs는 관리자 화면에서만
    { label: '사용 설명서', href: '/guide', loginOnly: true },
    { label: '보안·개인정보', href: '/security' },
    { label: '고객지원', href: '/dashboard/support' },
  ],
  약관: [
    { label: '개인정보처리방침', href: '/legal/privacy' },
    { label: '이용약관', href: '/legal/terms' },
    { label: '쿠키 정책', href: '/legal/cookies' },
  ],
}

export default async function Footer() {
  const adminClient = createAdminClient()
  const { data: rows } = await adminClient
    .from('front_settings')
    .select('key, value')
    .in('key', ['footer_info', 'footer_copyright', 'procurement_item_number', 'procurement_class_number', 'company_phone', 'company_biz_no'])

  const map = new Map((rows ?? []).map((r) => [r.key, r.value ?? '']))
  const footerInfo  = map.get('footer_info') ?? ''
  // 조달청 등록번호 — 값이 없으면 줄 자체를 렌더하지 않는다(빈칸·"-" 노출 금지)
  const itemNo  = (map.get('procurement_item_number') ?? '').trim()
  const classNo = (map.get('procurement_class_number') ?? '').trim()
  const procurement = [
    itemNo  ? `조달청 물품식별번호: ${itemNo}` : '',
    classNo ? `물품분류번호: ${classNo}` : '',
  ].filter(Boolean).join(' | ')
  // 회사 전화와 공정거래위원회 통신판매사업자 공개 화면(사업자번호로 조회한 목록). 값이 없으면 그 항목만 뺀다
  const phone = (map.get('company_phone') ?? '').trim()
  const bizNo = (map.get('company_biz_no') ?? '').replace(/\D/g, '')
  const copyright   = map.get('footer_copyright') ?? `© ${new Date().getFullYear()} CoreZent Inc. All rights reserved.`

  return (
    <footer className="border-t-2 border-ink bg-paper-shade/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        {/* 태블릿(md)은 브랜드를 한 줄 위에 두고 링크 4칸을 나란히 — 5칸이면 브랜드 소개가 4줄로 찌그러졌다 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-8 sm:gap-10">

          {/* 브랜드 */}
          <div className="col-span-2 sm:col-span-3 md:col-span-4 lg:col-span-1">
            <div className="flex items-center gap-2 font-bold text-lg text-ink mb-4">
              <span className="w-7 h-7 rounded border-[1.5px] border-seal flex items-center justify-center text-seal text-sm font-black -rotate-3">C</span>
              CoreZent
            </div>
            <p className="text-sm text-ink-soft leading-relaxed break-keep">
              공무원의 행정문서 작성을 돕는 프로그램을 만듭니다.
            </p>
          </div>

          {/* 링크 컬럼 */}
          {Object.entries(footerLinks).map(([category, links]) => (
            <div key={category}>
              {/* 제목 단계는 h2 — 본문이 h1/h2로 끝나는 페이지에서 h4로 뛰면 단계를 건너뛴다.
                  보이는 크기(text-sm font-bold)는 그대로다. */}
              <h2 className="text-sm font-bold text-ink mb-4">{category}</h2>
              {/* 링크를 블록으로 만들고 위아래 여백을 줘 손가락으로 누를 높이(약 44px)를 확보한다.
                  늘어난 여백만큼 줄 간격(space-y)을 줄여 보이는 간격은 이전과 같게 맞춘다. */}
              <ul className="space-y-0.5 -my-2">
                {links.map((link) => {
                  const item = (
                  <li key={link.label}>
                    {/* /manual은 페이지가 아니라 HTML을 중계하는 라우트라 Link 대신 새 탭 a로 연다 */}
                    {link.href.startsWith('http') || link.href === '/manual' ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 text-sm text-ink-soft hover:text-ink transition-colors"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className="block py-2.5 text-sm text-ink-soft hover:text-ink transition-colors"
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                  )
                  return link.loginOnly ? <LoginOnly key={link.label}>{item}</LoginOnly> : item
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* 하단 바 — 사업자 정보 */}
        <div className="mt-12 pt-8 border-t border-rule flex flex-col sm:flex-row justify-between items-start gap-4">
          <div className="shrink-0">
            <p className="text-xs text-ink-faint">{copyright}</p>
            {procurement && (
              <p className="text-xs text-ink-faint mt-1 font-mono">{procurement}</p>
            )}
          </div>
          <div className="text-xs text-ink-faint sm:text-right">
            {footerInfo && <p style={{ whiteSpace: 'pre-wrap' }}>{footerInfo}</p>}
            {(phone || bizNo) && (
              <p>
                {phone && <>전화: {phone}</>}
                {phone && bizNo && ' | '}
                {bizNo && (
                  <a
                    href={`https://www.ftc.go.kr/www/selectBizCommList.do?key=253&searchCnd=BRNO&searchKrwd=${bizNo}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-ink transition-colors"
                  >
                    사업자정보 확인
                  </a>
                )}
              </p>
            )}
          </div>
        </div>
      </div>
    </footer>
  )
}
