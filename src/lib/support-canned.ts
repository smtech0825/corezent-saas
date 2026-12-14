/**
 * @파일: lib/support-canned.ts
 * @설명: 회원 문의 답변 화면의 「자주 쓰는 답변」 — 저장 키·처음 초안·글 나누기(2026-12-14 수정계획 5-7).
 *        관리자 설정(front_settings)에 글 하나로 저장한다. 답변 사이는 `---` 한 줄, 각 답변의 첫 줄은 단추 이름.
 *        설정에 값이 아직 없을 때만 아래 초안을 쓴다 — 대표님이 비워서 저장하면 빈 값 그대로(단추 없음).
 *        클라이언트에서도 import하므로 비밀값을 넣지 말 것.
 */

/** front_settings 키 — 관리자만 읽고 쓰는 표(RLS 관리자 전용) */
export const CANNED_KEY = 'support_canned_replies'

/** 처음 초안 5개 — 지금 FAQ·결제 화면 문구에서만 가져왔다(환불 안내는 넣지 않음) */
export const DEFAULT_CANNED = `설치 파일 받는 곳
안녕하세요.
설치 파일은 로그인하신 뒤 다운로드 화면(https://www.corezent.com/download)에서 받으실 수 있습니다. 홈페이지 맨 아래 「다운로드」로도 들어갈 수 있습니다.
Windows PC에서 받아 설치하신 뒤 처음 열면 라이선스 키를 넣는 화면이 나옵니다.
감사합니다.
---
PC 변경 처리
안녕하세요.
PC 변경 요청 확인했습니다. 등록된 PC를 초기화해 두었습니다.
새 PC에서 지니워크를 열고 라이선스 키를 다시 넣어 인증해 주세요.
감사합니다.
---
세금계산서
안녕하세요.
기관 수의계약과 계좌이체 구매 건은 세금계산서를 발행해 드립니다.
대시보드 「설정」의 「기관 정보 · 세금계산서」에 기관명과 사업자등록번호를 저장해 주시면 발행할 때 그대로 사용합니다.
감사합니다.
---
계좌이체 입금 확인
안녕하세요.
입금이 확인되어 결제 완료로 처리했습니다.
지니워크 라이선스 키를 가입하신 메일로 보내 드렸고, 대시보드 「내 라이선스」 화면에서도 보실 수 있습니다.
감사합니다.
---
무료 체험 신청
안녕하세요.
로그인한 뒤 「무료 체험 신청」 버튼을 누르면 체험 키가 바로 나옵니다.
받은 날부터 14일 동안 PC 1대에서 쓸 수 있고, 한 분당 한 번만 받을 수 있습니다.
감사합니다.`

/** 답변 하나 — label=단추 이름, body=입력칸에 들어갈 글 */
export interface CannedReply {
  label: string
  body: string
}

/**
 * @함수명: parseCanned
 * @설명: 저장된 글을 답변 목록으로 나눕니다. `---`만 있는 줄이 경계, 각 덩어리의 첫 줄이 이름입니다.
 *        한 줄짜리 덩어리는 이름과 글이 같습니다. 빈 덩어리는 버립니다.
 * @매개변수: text - 설정에 저장된 글
 * @반환값: 답변 목록(순서 그대로)
 */
export function parseCanned(text: string): CannedReply[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/^\s*---\s*$/m)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [first, ...rest] = block.split('\n')
      const label = first.trim()
      const body = rest.join('\n').trim()
      return { label, body: body || label }
    })
}
