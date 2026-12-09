/**
 * @파일: lib/withdraw-scrub.ts
 * @설명: 회원 탈퇴 때 지우는 개인정보 목록 — 셀프 탈퇴(dashboard/settings/withdraw-actions.ts)와
 *        관리자 탈퇴(admin/users/actions.ts)가 같은 목록을 쓰도록 한 곳에 둔다(2026-12-09 개인정보 정리).
 *        ★ 남기는 것: 이름·이메일(주문·라이선스 거래 기록의 일부 — 전자상거래법 5년 보관, 재가입 차단 근거).
 *        ★ 지우는 것: 거래 기록이 아닌 연락처·사진·정산 계좌·기관 정보, 마케팅 동의.
 *        'use server' 파일은 함수만 내보낼 수 있어 상수는 여기 둔다.
 */

/** 탈퇴 시 profiles에서 비우는 칸 — status 변경과 같은 update에 펼쳐 넣는다 */
export const WITHDRAWN_PROFILE_SCRUB = {
  phone: null,
  avatar_url: null,
  payout_bank: null,
  payout_account_number: null,
  payout_account_holder: null,
  org_name: null,
  org_biz_reg_no: null,
  org_contact_name: null,
  tax_invoice_email: null,
  marketing_opt_in: false,
} as const

/**
 * 탈퇴 시 로그인 계정(auth) 메타데이터에서 지우는 키 — Supabase는 값이 null인 키를 삭제한다.
 * 가입 폼의 휴대폰·마케팅 동의, 소셜 로그인이 넣은 프로필 사진이 여기에 남아 있다.
 */
export const WITHDRAWN_METADATA_SCRUB = {
  phone: null,
  avatar_url: null,
  picture: null,
  marketing_opt_in: null,
} as const
