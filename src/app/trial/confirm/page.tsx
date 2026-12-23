/**
 * @파일: app/trial/confirm/page.tsx
 * @설명: 확인 메일의 단추가 여는 화면. 여기서 한 번 더 눌러야 확인된다
 *        (메일 보안 프로그램이 주소를 미리 열어 보는 것만으로 확인되지 않게).
 */

import type { Metadata } from 'next'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import Section, { SectionHeader } from '@/components/ui/Section'
import Button from '@/components/ui/Button'
import { createClient } from '@/lib/supabase/server'
import ConfirmEmailButton from './ConfirmEmailButton'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '이메일 확인',
  description: '지니워크 무료 체험 신청을 위한 이메일 확인 화면입니다.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default async function TrialConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token: raw } = await searchParams
  const token = typeof raw === 'string' ? raw : ''
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const back = encodeURIComponent(`/trial/confirm?token=${encodeURIComponent(token)}`)

  return (
    <div className="theme-paper min-h-screen bg-paper text-ink flex flex-col">
      <Navbar />
      <main className="flex-1">
        <Section width="text" className="pb-16 sm:pb-20">
          <SectionHeader label="무료 체험" title="이메일 확인" headingLevel="h1" />
          <div className="border border-rule bg-paper-raised rounded-xl p-5 sm:p-6 text-center">
            {user ? (
              <ConfirmEmailButton token={token} />
            ) : (
              <>
                <p className="mb-4 text-base text-ink-soft break-keep">체험을 신청하신 계정으로 로그인해 주세요.</p>
                <Button href={`/auth/login?redirect=${back}`} size="lg" className="w-full sm:w-auto">로그인하기</Button>
              </>
            )}
          </div>
        </Section>
      </main>
      <Footer />
    </div>
  )
}
