/**
 * @파일: app/legal/privacy/PrivacyDoc.tsx
 * @설명: 개인정보 처리방침 본문. 2026-12-16 시행본과 다음 개정본이 이 한 파일을 함께 쓴다.
 *        revision을 주면 개정본(시행일 · 개정 안내 · 보유 기간 · 1장과 4장의 체험 신청)으로 그린다. 공지일은 lib/privacy-revision.ts.
 *        ⚠️ 받는 항목·맡기는 업체·보관 위치·보유 기간이 실제와 같아야 한다 — 새 입력칸·새 외부 업체를 붙이면 여기도 고칠 것.
 *        탈퇴 시 지우는 칸은 lib/withdraw-scrub.ts, 기간 정리는 DB 함수 purge_expired_personal_data(070)와 맞춘다.
 *        항목·위탁 목록은 PrivacyItems.tsx(300줄 제한으로 분리).
 */

import type { ReactNode } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import type { PrivacyRevision } from '@/lib/privacy-revision'
import { LegalChrome, LegalSection, P, Bullets, LegalTable, Note, B } from '../_components/legal-ui'
import { CollectedItems, Processors } from './PrivacyItems'

/**
 * @컴포넌트: RevisionNotice
 * @설명: 시행일 전까지 지금 방침 맨 위에 붙는 개정 예고.
 */
export function RevisionNotice({ revision }: { revision: PrivacyRevision }) {
  return (
    <Note>
      <B>개인정보 처리방침 개정 예고</B> : {revision.effectiveLabel}부터 개인정보 처리방침이 바뀝니다({revision.noticeLabel} 공지). 그
      전날까지는 아래의 지금 방침이 적용됩니다. 무료 체험 신청을 Google 설문지 대신 웹사이트에서 받게 되어, 받는 항목(필수와 선택),
      목적, 보유 기간을 새로 적었습니다.{' '}
      <Link href="/legal/privacy/revised" className="text-pen hover:underline">바뀌는 방침 전체 보기</Link>
    </Note>
  )
}

/**
 * @컴포넌트: PrivacyDoc
 * @설명: 개인정보 처리방침 화면을 그립니다.
 * @매개변수: revision - 있으면 개정본, 없으면 2026-12-16 시행본 / updated - 제목 아래 시행일 글 / top - 맨 위 안내
 */
export default async function PrivacyDoc({ revision, updated, top }: { revision?: PrivacyRevision; updated: string; top?: ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const supportHref = user ? '/dashboard/support' : '/auth/login'

  return (
    <LegalChrome
      title="개인정보 처리방침"
      intro="주식회사 에스엠테크(브랜드: 코어젠트·CoreZent, 이하 「회사」)는 「개인정보 보호법」 등 관련 법령을 지키며, 회원의 개인정보를 다음과 같이 처리합니다."
      updated={updated}
      contactTitle="개인정보 관련 문의가 있으신가요?"
      contactDesc="개인정보 보호책임자에게 바로 전달됩니다."
      supportHref={supportHref}
    >
      {top}
      {revision ? (
        <Note>
          <B>개정 안내</B> : 이 방침은 {revision.effectiveLabel}부터 적용되며, 그 전날까지는{' '}
          <Link href={revision.inEffect ? '/legal/privacy/2026-12-16' : '/legal/privacy'} className="text-pen hover:underline">종전 방침(2026년 12월 16일 시행)</Link>이
          적용됩니다. 주요 변경: 무료 체험 신청을 Google 설문지 대신 웹사이트에서 받으며, 받는 항목(필수와 선택), 목적, 보유 기간을
          적었습니다. 예전에 Google 설문지로 받은 신청서는 시범 운영이 끝나는 2027년 6월 30일까지 보관한 뒤 파기하고, 신청해서 받은 무료 체험
          키의 이메일은 1년 뒤 지운다는 것도 적었습니다.
        </Note>
      ) : (
        <Note>
          <B>개정 안내</B> — 이 방침은 2026년 12월 16일부터 적용되며, 그 전날까지는{' '}
          <Link href="/legal/privacy/2026-05-18" className="text-pen hover:underline">종전 방침(2026년 5월 18일 시행)</Link>이
          적용됩니다. 주요 변경: 실제로 받는 항목(휴대폰, 소셜 로그인, 기관·세금계산서, 견적·문의, PC 고유번호, 무료 체험 AI 사용량)과
          맡기는 업체·보관 위치(싱가포르·서울·도쿄)를 모두 적고, 보유 기간을 법령 기준으로 나눴습니다.
        </Note>
      )}

      <LegalSection badge="1" title="처리하는 개인정보 항목과 목적">
        <CollectedItems revision={revision} />
      </LegalSection>

      <LegalSection badge="2" title="보유 기간">
        <P>회원 정보는 탈퇴할 때까지 보관합니다. 다만 아래 기록은 법령에 따라 정해진 기간 동안 따로 보관합니다.</P>
        <LegalTable
          head={['기록', '보관 기간', '근거']}
          rows={[
            ['계약·청약철회 기록, 대금 결제와 공급 기록', '5년 (이 기간에는 같은 이메일로 재가입 불가)', '전자상거래법'],
            ['소비자 불만과 분쟁 처리 기록(문의·고객지원·견적 요청 포함)', '3년', '전자상거래법'],
            ['세금계산서 관련 기록', '5년', '국세기본법'],
            ['로그인 기록(접속 IP 등)', '3개월', '통신비밀보호법'],
            ['라이선스 인증 기록(PC 고유번호)', '이용하는 동안, 끝난 뒤 거래 기록과 함께 5년', '부정 사용 방지·거래 기록'],
            ['무료 체험 AI 사용량 기록', '체험이 끝난 뒤 1년', '체험 한도 관리'],
            ...(revision ? [
              ['무료 체험 신청 기록(웹사이트 신청서)', '신청한 날부터 1년(탈퇴하면 바로 삭제)', '신청자의 동의'],
              // 라이선스 DB 함수 purge_gate_trial_emails(license-migrations/012)와 같아야 한다
              ['무료 체험 키의 이메일(웹사이트 신청과 시범 운영)', '키를 발급한 날부터 1년. 웹사이트 신청서를 받기 전에 나간 키 가운데 회사가 기간을 늘려 드린 키는 늘린 기간이 끝난 날부터 1년. 탈퇴해도 이 기간 동안 남습니다.', '같은 사람이 여러 번 신청하는 것 막기'],
              ['예전에 Google 설문지로 받은 무료 체험 신청서', '시범 운영이 끝나는 2027년 6월 30일까지 보관한 뒤 파기(본인이 요청하면 그 전에도 삭제)', '신청자의 동의'],
            ] : []),
            ['문의하기 스팸 방지용 IP', '1일', '부정 이용 방지'],
          ]}
        />
      </LegalSection>

      <LegalSection badge="3" title="제3자 제공">
        <P>회사는 회원의 개인정보를 제3자에게 제공하지 않습니다. 다만 다음 경우는 예외입니다.</P>
        <Bullets
          items={[
            '회원이 미리 동의한 경우',
            '법령에 특별한 규정이 있거나, 수사기관이 법령에서 정한 절차에 따라 요청한 경우',
          ]}
        />
      </LegalSection>

      <LegalSection badge="4" title="처리 위탁과 국외 이전">
        <Processors revised={!!revision} />
      </LegalSection>

      <LegalSection badge="5" title="회원의 권리와 행사 방법">
        <Bullets
          items={[
            '회원은 언제든 본인 개인정보의 열람, 정정·삭제, 처리 정지, 동의 철회(회원 탈퇴)를 요구할 수 있습니다.',
            '이름, 휴대폰, 기관 정보, 마케팅 수신 여부는 대시보드 「설정」에서 직접 고칠 수 있습니다.',
            '그 밖의 요청은 support@corezent.com 으로 보내 주시면 지체 없이 처리합니다.',
          ]}
        />
      </LegalSection>

      <LegalSection badge="6" title="만 14세 미만 아동">
        <P>회사는 만 14세 미만 아동의 회원 가입을 받지 않습니다.</P>
      </LegalSection>

      <LegalSection badge="7" title="쿠키">
        <P>
          회사는 로그인 유지와 방문 통계를 위해 쿠키를 씁니다. 쿠키의 종류와 거부하는 방법은{' '}
          <Link href="/legal/cookies" className="text-pen hover:underline">쿠키 정책</Link>을 참고해 주세요.
        </P>
      </LegalSection>

      <LegalSection badge="8" title="안전성 확보 조치">
        <Bullets
          items={[
            <><B>기술적 조치</B> — 비밀번호 단방향 암호화, 통신 구간 암호화(TLS), 데이터 접근 권한 최소화(관리자 외 접근 차단), 첨부파일 비공개 저장</>,
            <><B>관리적 조치</B> — 개인정보를 다루는 사람 최소화, 관리자 작업 기록 보관</>,
            <><B>물리적 조치</B> — 보안 인증을 받은 클라우드 인프라(Supabase, Vercel) 이용</>,
          ]}
        />
      </LegalSection>

      <LegalSection badge="9" title="파기 절차와 방법">
        <Bullets
          items={[
            '보유 기간이 끝나거나 처리 목적을 이루면 지체 없이 파기합니다.',
            '전자 파일은 복구할 수 없는 방법으로 지웁니다.',
            '법령에 따라 보관하는 기록은 다른 정보와 분리해 보관하고, 기간이 끝나면 파기합니다.',
          ]}
        />
      </LegalSection>

      <LegalSection badge="10" title="개인정보 보호책임자">
        <Bullets
          items={[
            <><B>개인정보 보호책임자</B> : 유승목(대표이사)</>,
            <><B>이메일</B> : support@corezent.com</>,
          ]}
        />
        <P>개인정보와 관련한 문의, 불만, 피해 구제는 위 책임자에게 신청하시면 지체 없이 답변하고 처리합니다.</P>
      </LegalSection>

      <LegalSection badge="11" title="권익 침해 구제 방법">
        <Bullets
          items={[
            '개인정보분쟁조정위원회 : (국번 없이) 1833-6972 / www.kopico.go.kr',
            '개인정보침해신고센터 : (국번 없이) 118 / privacy.kisa.or.kr',
            '대검찰청 사이버수사과 : (국번 없이) 1301 / www.spo.go.kr',
            '경찰청 사이버수사국 : (국번 없이) 182 / ecrm.police.go.kr',
          ]}
        />
      </LegalSection>

      <LegalSection badge="12" title="처리방침의 변경">
        <P>
          본 방침은 법령이나 서비스가 바뀌면 개정될 수 있습니다. 변경할 때는 시행일 최소 7일 전에 웹사이트로 공지하며, 중요한 변경은
          30일 전에 공지합니다.
        </P>
      </LegalSection>
    </LegalChrome>
  )
}
