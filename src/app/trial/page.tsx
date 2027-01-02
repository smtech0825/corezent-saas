/**
 * @파일: app/trial/page.tsx
 * @설명: 지니워크 무료 체험 화면(2026-12-14 수정계획 2-4, 대표님 결정 「로그인한 회원에게 바로 발급 · 한 분당 평생 1회」).
 *        로그인 전: 로그인 단추와 조건 / 로그인 뒤: [체험 키 받기] / 받은 뒤: 키 상자(끝났으면 요금 보기).
 *        관리자 설정의 체험 주소가 /trial일 때만 발급한다 — 설문 주소로 되돌리면 이 화면은 안내만 보인다.
 *        체험 관문(front_settings.trial_gate)이 켜져 있으면 키 받기 전에 이메일 확인 → 신청서 순서를 보인다.
 *        조건 숫자는 lib/trial.ts 상수로만 쓴다.
 */

import type { Metadata } from 'next'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import Section, { SectionHeader } from '@/components/ui/Section'
import Button from '@/components/ui/Button'
import TrialApplyButton from '@/components/common/TrialApplyButton'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildPageMetadata } from '@/lib/seo'
import { fetchDownloadInfo } from '@/lib/download-info'
import { fetchTrialApplyUrl, TRIAL_PAGE_PATH, TRIAL_DAYS } from '@/lib/trial'
import { findTrialFor, type TrialKey } from '@/lib/trial-issue'
import { confirmedEmailOf, fetchApplication, isTrialGateOn, type TrialApplication } from '@/lib/trial-gate'
import { JsonLd, breadcrumbJsonLd } from '@/lib/jsonld'
import TrialClaim from './TrialClaim'
import TrialKeyCard from './TrialKeyCard'
import TrialEmailVerify from './TrialEmailVerify'
import TrialSurvey from './TrialSurvey'

// 로그인·받은 키에 따라 화면이 달라지므로 요청마다 그린다(캐시하면 남의 키가 섞인다)
export const dynamic = 'force-dynamic'

export const metadata: Metadata = buildPageMetadata({
  path: TRIAL_PAGE_PATH,
  title: '지니워크 무료 체험',
  description: `지니워크를 받은 날부터 ${TRIAL_DAYS}일 동안 PC 1대에서 무료로 써 볼 수 있습니다. 회원이면 로그인한 뒤 이 화면에서 체험 키를 바로 받습니다.`,
})

const CARD = 'border border-rule bg-paper-raised rounded-xl p-5 sm:p-6 text-center'

/** 체험 조건과 준비물, AI 사용 안내. AI 안내의 근거는 체험 중계 함수 tester-ai-proxy(Anthropic만 부르고 내용은 저장하지 않음) */
function Rules() {
  return (
    <ul className="inline-block text-left text-base text-ink-soft leading-relaxed space-y-1 break-keep">
      <li>· 기간 : 받은 날부터 {TRIAL_DAYS}일</li>
      <li>· PC : 1대</li>
      <li>· 회원 한 분당 평생 한 번만 받을 수 있습니다</li>
      <li>· 준비물 : 인터넷에 연결된 윈도우 PC</li>
      <li>· AI 사용 : 체험하는 동안 Claude 사용료는 정해진 한도까지 저희가 부담합니다. Claude 키는 없어도 됩니다. 녹음 받아쓰기, 사진·영수증 읽기, 자료 조사, 자료 요약실은 본인의 Gemini 키가 필요합니다</li>
      <li>
        · 체험판의 AI 요청은 저희 중계 서버를 거치며 내용은 저장하지 않습니다. 대외비 자료는 본인 AI 키를 등록한 뒤 다뤄 주세요
        (<Link href="/security" className="text-mark underline underline-offset-4">보안·개인정보 안내</Link>)
      </li>
    </ul>
  )
}

export default async function TrialPage() {
  const supabase = await createClient()
  const admin = createAdminClient()
  const [{ data: { user } }, trialUrl, { release }] = await Promise.all([
    supabase.auth.getUser(),
    fetchTrialApplyUrl(admin),
    fetchDownloadInfo(),
  ])
  const enabled = trialUrl === TRIAL_PAGE_PATH
  const email = (user?.email ?? '').trim().toLowerCase()

  // 이미 받은 체험 키 — 조회가 실패하면 「없음」으로 보지 않고 안내만 한다(새로 만들게 두지 않는다)
  let existing: TrialKey | null = null
  let lookupFailed = false
  // 관문이 켜져 있을 때만 채운다
  let gate: { app: TrialApplication | null; email: string | null; name: string } | null = null
  if (user) {
    try {
      if (await isTrialGateOn(admin, user.id)) {
        const [app, { data: profile }] = await Promise.all([
          fetchApplication(admin, user.id),
          admin.from('profiles').select('name').eq('id', user.id).maybeSingle(),
        ])
        const confirmed = confirmedEmailOf(user, app)
        // 확인되지 않은 가입 이메일로는 찾지 않는다(남의 주소로 가입한 사람에게 그 주소의 키가 보이지 않게)
        existing = await findTrialFor(user.id, confirmed ?? '')
        gate = { app, email: confirmed, name: profile?.name ?? '' }
      } else {
        existing = await findTrialFor(user.id, email)
      }
    } catch {
      lookupFailed = true
    }
  }
  const installUrl = user ? release?.windowsUrl ?? null : null

  let body: React.ReactNode
  if (existing) {
    body = <TrialKeyCard trial={existing} fresh={false} installUrl={installUrl} />
  } else if (!enabled) {
    body = (
      <div className={CARD}>
        <p className="text-base text-ink-soft break-keep">지금은 이 화면에서 체험 키를 드리지 않습니다.</p>
        <div className="mt-4 flex justify-center"><TrialApplyButton placement="download" /></div>
      </div>
    )
  } else if (!user) {
    body = (
      <>
        <div className={CARD}>
          <p className="text-base text-ink-soft break-keep mb-4">체험 키는 회원에게 드립니다. 로그인하면 이 화면에서 바로 받을 수 있습니다.</p>
          <Button href={`/auth/login?redirect=${TRIAL_PAGE_PATH}`} size="lg" className="w-full sm:w-auto">로그인하고 체험 키 받기</Button>
          <p className="mt-3 text-sm text-ink-soft">
            처음이시면{' '}
            <Link href="/auth/register" className="text-mark underline underline-offset-4">회원가입</Link>
          </p>
        </div>
        <div className={CARD}><Rules /></div>
      </>
    )
  } else if (lookupFailed) {
    body = (
      <div className={CARD}>
        <p className="text-base text-ink-soft break-keep">체험 키를 확인하지 못했습니다. 잠시 뒤 이 화면을 새로 고쳐 주세요.</p>
      </div>
    )
  } else if (gate && !gate.email) {
    body = <TrialEmailVerify initialEmail={gate.app?.pending_email ?? email} alreadySent={!!gate.app?.pending_email} />
  } else if (gate?.email) {
    const a = gate.app
    body = (
      <TrialSurvey
        email={gate.email}
        submitted={!!a?.submitted_at}
        rules={<Rules />}
        installUrl={installUrl}
        initial={{
          orgName: a?.org_name ?? '', orgType: a?.org_type ?? '', orgTypeOther: a?.org_type_other ?? '',
          department: a?.department ?? '', applicantName: a?.applicant_name ?? gate.name,
          docTypes: a?.doc_types ?? [], docOther: a?.doc_other ?? '', hardestTask: a?.hardest_task ?? '',
          pcCount: a?.pc_count ?? '', pcEnv: a?.pc_env ?? '',
          feedbackAgreed: a?.submitted_at ? true : null, source: '', privacyAgreed: !!a?.submitted_at,
          optionalAgreed: !!a?.optional_agreed_at,
        }}
      />
    )
  } else if ((!email || !user.email_confirmed_at)) {
    body = (
      <div className={CARD}>
        <p className="text-base text-ink-soft break-keep">
          메일 확인이 끝난 계정만 체험 키를 받을 수 있습니다. 가입 때 받은 확인 메일을 먼저 눌러 주세요.
        </p>
      </div>
    )
  } else {
    body = <TrialClaim rules={<Rules />} email={email} installUrl={installUrl} />
  }

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: '홈', path: '/' },
          { name: '무료 체험', path: TRIAL_PAGE_PATH },
        ])}
      />
      <Navbar />

      <main className="flex-1">
        <Section width="text" className="pb-16 sm:pb-20">
          <SectionHeader
            label="무료 체험"
            title="지니워크 무료 체험"
            sub={
              <>
                공무원의 문서 업무시간을 줄여 주는 프로그램입니다. 공무원과 공공기관 직원의 문서용이며, 일반 회사 문서용이 아닙니다.
                <br />
                {`받은 날부터 ${TRIAL_DAYS}일 동안, PC 1대에서 써 볼 수 있습니다.`}
              </>
            }
            headingLevel="h1"
          />
          <div className="space-y-4">
            {/* 휴대폰 안내 — 키는 휴대폰에서 받아도 되지만 설치는 PC에서만 된다 */}
            <p className="md:hidden rounded-lg border border-caution/40 bg-caution/10 px-4 py-3 text-sm text-ink break-keep">
              지니워크는 Windows PC용 프로그램입니다. 키는 여기서 받고, 설치는 PC에서 해 주세요.
            </p>
            {body}
          </div>
        </Section>
      </main>

      <Footer />
    </div>
  )
}
