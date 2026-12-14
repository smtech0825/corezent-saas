'use client'

/**
 * @컴포넌트: RoleChangeButton / WithdrawBox
 * @설명: 회원 상세의 계정 관리(2026-12-14 수정계획 5-8) — 예전에는 회원 목록 모든 줄에 역할 드롭다운과
 *        빨간 「탈퇴」가 있었다. 이제 상세 화면에서만, 공용 확인창을 거쳐 바꾼다.
 *        실패하면 확인창을 닫지 않고 사유를 보여 준다(닫히면 처리된 줄 안다).
 */

import { useRouter } from 'next/navigation'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { changeRole, withdrawUser } from '../actions'

interface Target {
  userId: string
  email: string
}

/** 역할 줄의 「관리자로/사용자로 바꾸기」 */
export function RoleChangeButton({ userId, email, role }: Target & { role: string }) {
  const router = useRouter()
  const confirm = useConfirm()
  const toAdmin = role !== 'admin'

  async function handle() {
    const ok = await confirm({
      title: toAdmin ? '관리자 권한을 줄까요?' : '관리자 권한을 뺄까요?',
      rows: [
        { label: '회원', value: email },
        { label: '바뀜', value: toAdmin ? '사용자 → 관리자' : '관리자 → 사용자' },
      ],
      body: toAdmin
        ? '관리자는 모든 회원 정보·주문·라이선스를 보고 바꿀 수 있습니다.'
        : '이 계정은 관리자 화면에 더 이상 들어올 수 없게 됩니다.',
      action: toAdmin ? '관리자로 바꾸기' : '사용자로 바꾸기',
      danger: true,
      run: async () => {
        try {
          await changeRole(userId, toAdmin ? 'admin' : 'user')
          return null
        } catch (err) {
          console.error('[AccountActions] 역할 변경 실패:', err)
          return '권한 변경에 실패했습니다. 잠시 후 다시 시도해 주세요.'
        }
      },
    })
    if (ok) router.refresh()
  }

  return (
    <button
      type="button"
      onClick={handle}
      className="shrink-0 text-xs text-ink-soft hover:text-ink border border-rule hover:border-ink-faint rounded-lg px-3 py-1.5 transition-colors"
    >
      {toAdmin ? '관리자로 바꾸기' : '사용자로 바꾸기'}
    </button>
  )
}

/** 상세 화면 맨 아래 「회원 탈퇴 처리」 칸 — 이미 탈퇴한 회원에게는 그리지 않는다(page.tsx) */
export function WithdrawBox({ userId, email }: Target) {
  const router = useRouter()
  const confirm = useConfirm()
  // 지우는 칸 목록은 lib/withdraw-scrub.ts와 같다(연락처·사진·정산 계좌·기관 정보·마케팅 동의)
  const effect = '로그인이 막히고 연락처·프로필 사진·정산 계좌·기관 정보가 지워집니다. 주문·라이선스 기록은 남습니다. 되돌릴 수 없습니다.'

  async function handle() {
    const ok = await confirm({
      title: '이 회원을 탈퇴 처리할까요?',
      rows: [{ label: '회원', value: email }],
      body: effect,
      action: '탈퇴 처리',
      danger: true,
      run: async () => {
        const result = await withdrawUser(userId)
        return result?.error ? `탈퇴 처리에 실패했습니다. ${result.error}` : null
      },
    })
    if (ok) router.refresh()
  }

  return (
    <section className="border border-danger/30 rounded-card p-5">
      <h2 className="text-sm font-semibold text-danger mb-1">회원 탈퇴 처리</h2>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm text-ink-soft break-keep">{effect}</p>
        <button
          type="button"
          onClick={handle}
          className="shrink-0 self-start sm:self-auto text-sm text-danger border border-danger/40 hover:bg-danger-soft rounded-lg px-4 py-2 transition-colors"
        >
          탈퇴 처리
        </button>
      </div>
    </section>
  )
}
