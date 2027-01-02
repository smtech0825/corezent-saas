/**
 * @파일: app/legal/terms/TermsDoc.tsx
 * @설명: 이용약관 본문. 2026-12-16 시행본과 다음 개정본이 이 한 파일을 함께 쓴다.
 *        2026-12-16 시행본은 대표님 승인 수정안(법률문서_수정안_2026-12-09.md 2장)을 옮긴 것.
 *        revision을 주면 개정본(시행일 · 개정 안내 · 회사 전화 · 제5조 1·2항 · 부칙)으로 그린다. 공지일과 시행일은 lib/terms-revision.ts.
 *        ⚠️ 사실관계(결제 수단·PC 변경 횟수·환불 기준 등)가 바뀌면 이 문서도 같이 고칠 것.
 *        뒷부분(제6조~부칙)은 TermsLater.tsx — 파일 300줄 제한 때문에 나눴다.
 */

import type { ReactNode } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { TermsRevision } from '@/lib/terms-revision'
import { LegalChrome, LegalSection, P, SubLabel, Group, Bullets, OL, Note, B } from '../_components/legal-ui'
import TermsLater from './TermsLater'

/**
 * @컴포넌트: TermsNotice
 * @설명: 시행일 전까지 지금 약관 맨 위에 붙는 개정 예고.
 */
export function TermsNotice({ revision }: { revision: TermsRevision }) {
  return (
    <Note>
      <B>이용약관 개정 예고</B> : {revision.effectiveLabel}부터 이용약관이 바뀝니다({revision.noticeLabel} 처음 공지,{' '}
      {revision.updatedLabel} 고침). 그 전날까지는 아래의 지금 약관이 적용됩니다. 요금을 부가가치세를 뺀 금액과 실제 결제
      금액(부가가치세 포함)으로 함께 표시하고(제5조), 시행일 전에 시작한 자동 갱신 구독의 결제 금액을 부칙에 적었습니다. 결제 수단
      안내(제5조)와 회사 전화번호(제1조)도 고쳤습니다.
      <span className="block mt-2">
        2027년 2월 10일부터 새로 구매하시는 지니워크 요금은 부가가치세 별도로 바뀌며, 지금 요금에 부가가치세 10%를 더한 금액으로
        결제합니다. 예를 들어 1PC 월간은 9,900원에서 10,890원으로, 1PC 연간은 99,000원에서 108,900원으로 바뀝니다. 시행일 전에
        시작한 자동 갱신 구독은 부칙에 따라 종전 결제 금액을 적용합니다.
      </span>
      <span className="block mt-2">
        결제대행사를 바꾸는 동안 지니워크의 새 구매는 신용카드 결제를 잠시 멈추고 계좌이체로 받습니다.
      </span>
      <Link href="/legal/terms/revised" className="inline-block mt-2 text-pen hover:underline">바뀌는 약관 전체 보기</Link>
    </Note>
  )
}

/** 회사 전화(front_settings.company_phone). 없거나 못 읽으면 빈 글자 */
async function companyPhone(): Promise<string> {
  const { data } = await createAdminClient().from('front_settings').select('value').eq('key', 'company_phone').maybeSingle()
  return String(data?.value ?? '').trim()
}

/**
 * @컴포넌트: TermsDoc
 * @설명: 이용약관 화면을 그립니다. 문의 버튼은 로그인 여부에 따라 고객지원 또는 로그인으로 보냅니다.
 * @매개변수: revision - 있으면 개정본, 없으면 2026-12-16 시행본 / updated - 제목 아래 시행일 글 / top - 맨 위 안내
 */
export default async function TermsDoc({ revision, updated, top }: { revision?: TermsRevision; updated: string; top?: ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const supportHref = user ? '/dashboard/support' : '/auth/login'
  // 회사 전화는 개정본(제1조 3항)에만 적는다. 사이트 설정 값이라 못 읽으면 전화 항목만 빠진다
  const phone = revision ? await companyPhone() : ''

  return (
    <LegalChrome
      title="이용약관"
      intro="코어젠트(CoreZent)에서 소프트웨어를 구매하고 이용하실 때 적용되는 약관입니다. 회원 가입이나 구매 전에 읽어 주세요."
      updated={updated}
      contactTitle="약관에 대해 궁금한 점이 있으신가요?"
      contactDesc="고객지원으로 문의해 주시면 답변드립니다."
      supportHref={supportHref}
    >
      {top}
      {revision ? (
        <Note>
          <B>개정 안내</B> : 이 약관은 {revision.effectiveLabel}부터 적용되며, 그 전날까지는{' '}
          <Link href={revision.inEffect ? '/legal/terms/2026-12-16' : '/legal/terms'} className="text-pen hover:underline">종전 약관(2026년 12월 16일 시행)</Link>이
          적용됩니다. 주요 변경: 요금을 부가가치세를 뺀 금액과 실제 결제 금액(부가가치세 포함)으로 함께 표시하며(제5조), 시행일 전에
          시작한 자동 갱신 구독의 결제 금액을 부칙에 적었습니다. 결제 수단 안내(제5조)와 회사 전화번호(제1조)도 고쳤습니다.
        </Note>
      ) : (
        <Note>
          <B>개정 안내</B> — 이 약관은 2026년 12월 16일부터 적용되며, 그 전날까지는{' '}
          <Link href="/legal/terms/2026-05-18" className="text-pen hover:underline">종전 약관(2026년 5월 18일 시행)</Link>이
          적용됩니다. 주요 변경: 회사 정보(주식회사 에스엠테크) 명시, 원화 결제·계좌이체·세금계산서, PC 대수별 라이선스와 PC 변경,
          AI 키·기관 AI 크레딧, 환불 기준(7일 이내·PC 인증 전이면 전액 환불)과 계좌이체 환불 방법, 탈퇴 조건.
        </Note>
      )}

      <LegalSection badge="1" title="제1조 (목적 및 정의)">
        <Group>
          <SubLabel>1. 목적</SubLabel>
          <P>
            본 약관은 주식회사 에스엠테크(브랜드: 코어젠트·CoreZent, 이하 &quot;회사&quot;)가 운영하는 웹사이트(www.corezent.com)에서
            판매·제공하는 소프트웨어와 관련 서비스(이하 &quot;서비스&quot;)를 이용할 때 회사와 회원 사이의 권리, 의무 및 책임 사항을
            정하는 것을 목적으로 합니다.
          </P>
        </Group>
        <Group>
          <SubLabel>2. 정의</SubLabel>
          <Bullets
            items={[
              <><B>&quot;회원&quot;</B> — 본 약관에 동의하고 회사와 서비스 이용 계약을 맺은 자(기관·단체 명의로 가입한 경우 그 기관·단체를 포함)</>,
              <><B>&quot;디지털 콘텐츠&quot;</B> — 회사가 판매하는 데스크톱 프로그램(지니워크 등)과 그 업데이트</>,
              <><B>&quot;라이선스 키&quot;</B> — 디지털 콘텐츠를 사용하기 위해 프로그램에 입력하는 고유한 인증 문자열</>,
              <><B>&quot;PC 인증&quot;</B> — 라이선스 키를 프로그램에 입력해 해당 PC를 사용 가능 상태로 등록하는 것</>,
              <><B>&quot;사용 대수&quot;</B> — 하나의 라이선스로 PC 인증을 할 수 있는 PC의 수(구매한 옵션에 따름)</>,
              <><B>&quot;구독&quot;</B> — 정해진 주기(월·연)마다 결제해 디지털 콘텐츠를 계속 이용하는 방식</>,
              <><B>&quot;AI 키&quot;</B> — 회원이 AI 회사(Anthropic의 Claude, Google의 Gemini 등)에서 본인 명의로 발급받아 프로그램에 등록하는 이용 키</>,
            ]}
          />
        </Group>
        <Group>
          <SubLabel>3. 회사 정보</SubLabel>
          <Bullets
            items={[
              '상호 : 주식회사 에스엠테크 · 대표자 : 유승목',
              '사업자등록번호 : 357-88-01674 · 통신판매업신고 : 2026-서울서초-2397',
              `주소 : 서울시 서초구 바우뫼로7길 8 306-58 · 이메일 : support@corezent.com${phone ? ` · 전화 : ${phone}` : ''}`,
            ]}
          />
        </Group>
      </LegalSection>

      <LegalSection badge="2" title="제2조 (약관의 명시 및 변경)">
        <OL
          items={[
            '회사는 본 약관을 회원이 쉽게 알 수 있도록 웹사이트에 게시합니다.',
            '회사는 관련 법령을 위배하지 않는 범위에서 본 약관을 변경할 수 있습니다. 변경할 때는 시행일 최소 7일 전에 웹사이트나 이메일로 공지하며, 회원에게 불리한 변경은 30일 전에 공지합니다.',
            '회원이 변경된 약관에 동의하지 않으면 회원 탈퇴를 요청할 수 있습니다. 공지된 시행일 이후에도 서비스를 계속 이용하시면 변경된 약관에 동의하신 것으로 봅니다.',
          ]}
        />
      </LegalSection>

      <LegalSection badge="3" title="제3조 (회원 가입 및 계정 관리)">
        <OL
          items={[
            <><B>가입 자격</B> — 회원 가입은 만 14세 이상부터 가능합니다.</>,
            <><B>계약 성립</B> — 회원이 본 약관에 동의하고 회사가 정한 가입 절차를 마치면 회사가 이를 승낙함으로써 이용 계약이 성립합니다. 가입은 이메일로 하거나 카카오·네이버·구글·GitHub 계정을 연결해서 할 수 있습니다.</>,
            <><B>회원의 의무</B> — 회원은 가입할 때 정확한 정보를 제공해야 하며, 등록 정보가 바뀌면 바로 수정해야 합니다.</>,
            <><B>계정 보안</B> — 회원은 본인의 계정과 비밀번호를 안전하게 관리할 책임이 있습니다. 계정이 무단으로 사용된 것을 알게 되면 바로 회사에 알려야 합니다.</>,
          ]}
        />
      </LegalSection>

      <LegalSection badge="4" title="제4조 (라이선스와 서비스 이용)">
        <Group>
          <SubLabel>1. 라이선스 부여</SubLabel>
          <P>
            회사는 회원에게 디지털 콘텐츠를 구매한 기간 동안, 구매한 사용 대수만큼 사용할 수 있는{' '}
            <B>비독점적·양도 불가 라이선스</B>를 부여합니다. 회원은 디지털 콘텐츠를 소유하는 것이 아니라 사용할 권리를 얻습니다.
          </P>
        </Group>
        <Group>
          <SubLabel>2. 라이선스 키 발급</SubLabel>
          <Bullets
            items={[
              <><B>신용카드 결제</B> : 결제가 끝나면 바로 대시보드 「내 라이선스」에서 키를 확인할 수 있으며, 키 안내 메일도 발송됩니다.</>,
              <><B>계좌이체</B> : 회사가 입금을 확인한 뒤 발급합니다. 지니워크는 가입하신 이메일로 키를 보내 드리고 「내 라이선스」에도 표시합니다.</>,
              <><B>기관 계약</B> : 계약에서 정한 대로 회사가 발급합니다.</>,
            ]}
          />
        </Group>
        <Group>
          <SubLabel>3. PC 인증과 PC 변경</SubLabel>
          <Bullets
            items={[
              '라이선스 키는 사용 대수만큼의 PC에서 인증할 수 있습니다.',
              '사용하던 PC를 바꿀 때는 대시보드 「내 라이선스」의 [PC 변경]을 누르거나, 대시보드 「고객지원」에서 문의 유형 「PC 변경」으로 요청하시면 됩니다.',
              '부정 사용을 막기 위해 PC 변경 횟수는 제한될 수 있습니다(현재 30일에 2회, 평생 3회. 여러 대용 키는 평생 횟수에 PC 대수를 곱합니다). 이를 넘는 경우에는 고객지원으로 요청해 주세요.',
            ]}
          />
        </Group>
        <Group>
          <SubLabel>4. AI 기능과 AI 사용료</SubLabel>
          <Bullets
            items={[
              '지니워크의 문서 작성 등 AI 기능을 쓰려면 회원 본인 명의의 AI 키(Claude·Gemini)를 등록해야 합니다.',
              'AI 사용료는 회사 요금에 포함되어 있지 않으며, AI 회사가 회원에게 직접 청구합니다.',
              'AI 키의 발급·결제·사용 한도, 그리고 AI 회사로 보내는 내용의 처리는 해당 AI 회사의 약관과 정책을 따릅니다.',
              '기관은 본인 AI 키 대신 회사를 통해 AI 크레딧을 구입해 회사의 AI 계정으로 사용할 수 있습니다. 이 경우 사용료는 구입한 크레딧에서 차감되며, 금액과 한도는 기관과 맺은 계약을 따릅니다.',
            ]}
          />
        </Group>
        <Group>
          <SubLabel>5. 생성 결과의 확인</SubLabel>
          <P>
            AI 기능으로 만든 문서는 초안입니다. 회원은 내용·숫자·법령 인용 등을 직접 확인한 뒤 사용해야 합니다. 회사는 생성 결과가
            회원의 특정 목적에 맞는다거나 오류가 없다고 보증하지 않습니다.
          </P>
        </Group>
        <Group>
          <SubLabel>6. 무료 체험</SubLabel>
          <Bullets
            items={[
              '회사는 회사가 정한 기간과 조건으로 무료 체험을 제공할 수 있습니다.',
              '체험은 웹사이트의 「무료 체험 신청」으로 신청합니다.',
              '체험 키의 AI 기능은 회사가 정한 사용 한도 안에서 제공합니다. 한도를 다 쓰면 회원 본인의 AI 키를 등록해 계속 쓸 수 있습니다.',
            ]}
          />
        </Group>
        <Group>
          <SubLabel>7. 금지 행위</SubLabel>
          <P>회원은 다음 행위를 해서는 안 됩니다.</P>
          <Bullets
            items={[
              '디지털 콘텐츠를 제3자에게 양도, 재판매, 임대, 재배포하는 행위',
              '라이선스 키를 공유하거나 무단으로 복제하는 행위, 사용 대수를 넘어 사용하려는 행위',
              '디지털 콘텐츠를 역설계(reverse engineering), 디컴파일, 분해하는 행위',
              '저작권 표시나 보호 장치를 제거하거나 바꾸는 행위',
              '자동화 도구·봇 등으로 서비스를 부정 이용하거나 정상적인 운영을 방해하는 행위',
            ]}
          />
          <P>
            위반이 확인되면 회사는 라이선스를 회수하고 계정을 정지할 수 있습니다. 이 경우 위반 때문에 이용하지 못한 기간의 요금은
            돌려드리지 않습니다.
          </P>
        </Group>
      </LegalSection>

      <LegalSection badge="5" title="제5조 (요금과 결제)">
        <OL
          items={[
            revision
              ? <><B>요금 표시</B> : 요금은 원화로, 부가가치세를 뺀 금액과 실제 결제 금액(부가가치세 포함)을 함께 표시합니다.</>
              : <><B>요금 표시</B> — 요금은 원화로, 부가가치세를 포함해 표시합니다.</>,
            revision
              ? <><B>결제 수단</B> : 신용카드와 계좌이체로 결제할 수 있습니다. 신용카드 결제는 결제 화면에 표시된 결제대행사가 처리하며, 영수증도 그 결제대행사가 발행합니다. 해외 결제대행사를 이용하는 경우 카드사에 따라 해외 결제 수수료가 붙을 수 있습니다. 일부 결제 수단을 제공하지 않을 때는 결제 화면에서 안내합니다.</>
              : <><B>결제 수단</B> — 신용카드와 계좌이체로 결제할 수 있습니다. 신용카드 결제는 결제대행사 Lemon Squeezy(미국)가 처리하며, 영수증도 Lemon Squeezy가 발행합니다. 카드사에 따라 해외 결제 수수료가 붙을 수 있습니다.</>,
            <><B>계좌이체</B> — 로그인한 뒤 주문하고, 안내된 계좌로 <B>3일 안에</B> 입금해 주셔야 합니다. 기한 안에 입금이 확인되지 않으면 주문이 취소될 수 있습니다. 계좌이체 구매는 자동 갱신되지 않는 1회 결제이므로, 기간이 끝나면 다시 구매해야 합니다.</>,
            <><B>세금계산서</B> — 기관 수의계약과 계좌이체 구매 건은 세금계산서를 발행합니다. 대시보드 「설정」의 「기관 정보 · 세금계산서」에 기관명과 사업자등록번호를 저장해 두시면 그 정보로 발행합니다.</>,
            <><B>구독 자동 갱신</B> — 신용카드로 구매한 구독은 회원이 해지하지 않는 한 결제 주기마다 자동으로 갱신·청구됩니다. 회원은 대시보드 「결제」에서 언제든 자동 갱신을 해지할 수 있습니다.</>,
            <><B>기관 계약</B> — 기관과 견적서·계약서로 따로 정한 내용(기간, 대수, 금액, 결제 방법 등)이 있으면 그 내용이 본 약관보다 우선합니다.</>,
          ]}
        />
      </LegalSection>

      <TermsLater revision={revision} />
    </LegalChrome>
  )
}
