/**
 * @파일: app/legal/cookies/page.tsx
 * @설명: 쿠키 정책(2026-12-16 시행) — 대표님 승인 수정안(법률문서_수정안_2026-12-09.md 4장) 반영.
 *        종전 정책(2026-05-18 시행)은 /legal/cookies/2026-05-18 에 보관.
 *        ⚠️ 쿠키 목록은 실제 코드와 같아야 한다: cookie_consent·utm_data(lib/cookies.ts), return_to(middleware.ts),
 *        cz_signup_method(lib/signup-tracking.ts), cz_ref(r/[code] — 제휴 켤 때만), GA는 Analytics.tsx(「모두 허용」 뒤에만).
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { buildPageMetadata } from '@/lib/seo'
import { LegalChrome, LegalSection, P, Bullets, LegalTable, Note, B } from '../_components/legal-ui'

export const metadata: Metadata = buildPageMetadata({
  path: '/legal/cookies',
  title: '쿠키 정책',
  description: '코어젠트(CoreZent) 웹사이트가 쓰는 쿠키의 이름·용도·보관 기간과 거부 방법을 안내합니다.',
})

/**
 * @함수명: CookiesPage
 * @설명: 쿠키 정책 화면을 그립니다.
 */
export default async function CookiesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const supportHref = user ? '/dashboard/support' : '/auth/login'

  return (
    <LegalChrome
      title="쿠키 정책"
      intro="코어젠트(CoreZent) 웹사이트(www.corezent.com)가 쿠키와 브라우저 저장소를 어떻게 쓰는지 안내합니다."
      updated="시행일: 2026년 12월 16일"
      contactTitle="쿠키 사용에 대해 궁금한 점이 있으신가요?"
      contactDesc="support@corezent.com 으로 문의해 주세요."
      supportHref={supportHref}
    >
      <Note>
        <B>개정 안내</B> — 이 정책은 2026년 12월 16일부터 적용되며, 그 전날까지는{' '}
        <Link href="/legal/cookies/2026-05-18" className="text-pen hover:underline">종전 정책(2026년 5월 18일 시행)</Link>이
        적용됩니다. 주요 변경: 쿠키 선택 방식 안내, 실제 쿠키 이름과 보관 기간 목록 추가, 쓰지 않는 기능 쿠키 설명 삭제.
      </Note>

      <LegalSection badge="1" title="쿠키 선택">
        <P>
          처음 방문하면 쿠키 안내가 나타나며 「필수만 허용」이나 「모두 허용」을 고를 수 있습니다. 필수 쿠키는 사이트가 동작하는 데 꼭
          필요해 끌 수 없습니다. 방문 통계(Google Analytics)는 「모두 허용」을 고른 경우에만 작동합니다.
        </P>
      </LegalSection>

      <LegalSection badge="2" title="쿠키란 무엇인가요?">
        <P>
          쿠키는 웹사이트가 방문자의 브라우저에 저장하는 작은 텍스트 파일입니다. 로그인 상태를 유지하거나 방문 통계를 내는 데 쓰입니다.
        </P>
      </LegalSection>

      <LegalSection badge="3" title="사용하는 쿠키">
        <LegalTable
          head={['이름', '용도', '보관 기간', '구분']}
          rows={[
            ['cookie_consent', '쿠키 선택(필수만 / 모두) 기억', '1년', '필수'],
            ['sb-…-auth-token', '로그인 유지(Supabase)', '로그아웃할 때까지', '필수'],
            ['return_to', '로그인한 뒤 돌아갈 화면 기억', '10분', '필수'],
            ['cz_signup_method', '소셜 가입 직후 가입 방식 확인(이름 등 개인정보 없음)', '60초', '필수'],
            ['utm_data', '어느 광고나 링크로 들어왔는지 기억(개인을 알아볼 수 있는 정보 없음)', '30일', '유입 경로'],
            ['cz_ref', '추천 링크로 들어온 경우 추천 코드 기억(추천 프로그램 운영 중일 때만)', '30일', '유입 경로'],
            ['_ga, _ga_…', '방문 통계(Google Analytics) — 「모두 허용」 시에만', '최대 2년', '분석'],
          ]}
        />
        <P>
          이 밖에 「아이디 저장」을 선택하면 로그인 이메일이, 대시보드 첫 안내를 닫으면 그 상태가 브라우저 저장소(localStorage)에
          저장됩니다. 이 값은 회사 서버로 보내지 않습니다. Vercel의 접속 통계는 쿠키를 쓰지 않습니다.
        </P>
      </LegalSection>

      <LegalSection badge="4" title="다른 회사의 쿠키">
        <Bullets
          items={[
            <><B>결제대행사(Lemon Squeezy)</B> — 신용카드 결제 화면은 Lemon Squeezy가 운영하며, 그 화면의 쿠키는 Lemon Squeezy 정책을 따릅니다.</>,
            <><B>Google Analytics</B> — 「모두 허용」을 고른 경우에만 위 _ga 쿠키를 저장합니다.</>,
          ]}
        />
      </LegalSection>

      <LegalSection badge="5" title="쿠키 거부 및 관리 방법">
        <P>
          선택을 바꾸려면 브라우저에서 이 사이트의 쿠키를 지우면 됩니다. 다음 방문 때 쿠키 안내가 다시 나타납니다. 주요 브라우저의 쿠키
          관리 위치는 아래와 같습니다.
        </P>
        <Bullets
          items={[
            <><B>Chrome</B>: 설정 → 개인정보 보호 및 보안 → 쿠키 및 기타 사이트 데이터</>,
            <><B>Edge</B>: 설정 → 쿠키 및 사이트 권한 → 쿠키 및 사이트 데이터 관리 및 삭제</>,
            <><B>Safari</B>: 환경설정 → 개인 정보 보호 → 쿠키 및 웹 사이트 데이터</>,
            <><B>Firefox</B>: 설정 → 개인 정보 및 보안 → 쿠키와 사이트 데이터</>,
          ]}
        />
        <Note>
          <B>참고</B>: 필수 쿠키까지 차단하면 로그인, 라이선스 확인, 결제 등 핵심 기능을 이용할 수 없습니다.
        </Note>
      </LegalSection>

      <LegalSection badge="6" title="정책의 변경">
        <P>
          본 정책은 법령이나 서비스가 바뀌면 개정될 수 있습니다. 변경할 때는 시행일 최소 7일 전에 이 페이지에 공지합니다.
        </P>
      </LegalSection>
    </LegalChrome>
  )
}
