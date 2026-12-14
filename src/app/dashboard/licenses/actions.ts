'use server'

/**
 * @파일: dashboard/licenses/actions.ts
 * @설명: 내 라이선스의 [PC 변경] 서버 기능(2026-12-14 수정계획 4-3, 대표님 결정 「평생 3번 · 대시보드에서 스스로 해제」).
 *        로그인한 회원 본인의 구매 기록(licenses, RLS로 본인 것만 읽힘)에 있는 사용 중 지니워크 키만 해제한다.
 *        해제는 앱이 쓰던 기존 함수(reset_geniework_hwids — 키별 잠금·기간 제한·기록 보존)를 그대로 부른다.
 *        남은 횟수가 0이면 해제하지 않는다 — 해제만 되고 새 PC 인증이 평생 상한에 막히는 일을 없애려고.
 */

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { resetHwidsForKeyGenieWork } from '@/app/api/license/_lib_supabase'
import { logLicenseReset } from '@/lib/licenseResetLog'
import { loadPcStatus } from './_lib/pc-status'

/** 결과 — 실패면 화면에 그대로 보여 줄 문구 */
export type PcChangeResult = { ok: true } | { ok: false; message: string }

/** 한국 날짜(예: 2027년 1월 5일) */
const kstDay = (iso: string) =>
  new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso))

/**
 * @함수명: changeMyPc
 * @설명: 회원 본인 지니워크 키에 인증된 PC를 해제합니다.
 * @매개변수: licenseId - 내 라이선스 목록의 구매 기록 번호(licenses.id)
 * @반환값: PcChangeResult
 */
export async function changeMyPc(licenseId: string): Promise<PcChangeResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: '로그인이 풀렸습니다. 다시 로그인해 주세요.' }

  const { data: lic } = await supabase
    .from('licenses').select('serial_key, status, products(slug)')
    .eq('id', licenseId).eq('user_id', user.id).maybeSingle()
  const prod = lic?.products as { slug?: string } | { slug?: string }[] | null | undefined
  const slug = Array.isArray(prod) ? prod[0]?.slug : prod?.slug
  if (!lic || slug !== 'geniework' || lic.status !== 'active') {
    return { ok: false, message: '사용 중인 지니워크 키만 PC를 바꿀 수 있습니다.' }
  }
  const key = String(lic.serial_key)

  const st = (await loadPcStatus([key])).get(key)
  if (!st || !st.usable) return { ok: false, message: '이 키는 지금 PC를 바꿀 수 없습니다. 고객지원으로 문의해 주세요.' }
  if (st.pcs === 0) return { ok: false, message: '인증된 PC가 없습니다. 새 PC에서 바로 키를 넣어 인증하세요.' }
  if (st.left <= 0) return { ok: false, message: 'PC 변경 횟수를 다 쓰셨습니다. 고객지원으로 문의해 주세요.' }
  if (st.nextAt) {
    return { ok: false, message: `${st.periodDays}일에 ${st.periodMax}번까지입니다. ${kstDay(st.nextAt)}부터 다시 할 수 있습니다.` }
  }

  // 개인정보처리방침 「PC 변경을 요청할 때는 접속 IP도 기록」 — 앱 경로(/api/license/reset)와 같은 기록
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  await logLicenseReset({ licenseKey: key, product: 'geniework', ip })

  try {
    const r = await resetHwidsForKeyGenieWork(key)
    if (!r.ok) {
      if (r.reason === 'RESET_PERIOD_LIMITED' && r.nextAllowedAt) {
        return { ok: false, message: `${st.periodDays}일에 ${st.periodMax}번까지입니다. ${kstDay(r.nextAllowedAt)}부터 다시 할 수 있습니다.` }
      }
      if (r.reason === 'RATE_LIMITED') return { ok: false, message: '요청이 너무 잦습니다. 잠시 뒤 다시 눌러 주세요.' }
      console.error('[pc-change] 해제 거부(예상 외):', r.reason)
      return { ok: false, message: 'PC를 해제하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }
    }
  } catch {
    return { ok: false, message: 'PC를 해제하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }
  }
  revalidatePath('/dashboard/licenses')
  return { ok: true }
}
