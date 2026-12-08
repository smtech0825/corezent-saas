/**
 * @파일: admin/gw-keys/_lib/formUi.ts
 * @설명: 지니워크 라이선스 관리 화면(개인·기관)의 폼 모양 — 버튼·입력칸·카드 클래스 한 벌.
 *        값은 관리자 화면 공용 규격 그대로다(제출 버튼 = w-full sm:w-auto · px-5 py-3 sm:py-2.5,
 *        카드 = rounded-card). 화면마다 사본을 두지 않으려고 모아 둔다. 순수 문자열뿐이라
 *        서버·클라이언트 어느 쪽에서도 쓸 수 있다.
 */

const BTN_BASE = 'w-full sm:w-auto inline-flex items-center justify-center gap-2 font-semibold text-sm px-5 py-3 sm:py-2.5 rounded-xl transition-colors disabled:opacity-60 disabled:cursor-not-allowed'

/** 저장·발급 같은 주 동작 */
export const BTN_PRIMARY = `${BTN_BASE} bg-mark hover:brightness-95 text-white`
/** 돌아가기·복사 같은 보조 동작 */
export const BTN_SECONDARY = `${BTN_BASE} border border-rule text-ink-soft hover:text-ink hover:border-ink-faint`
/** 초기화처럼 되돌릴 수 없는 동작 */
export const BTN_DANGER = `${BTN_BASE} bg-danger-soft border border-danger/30 text-danger hover:border-danger/50`

export const INPUT_CLS = 'w-full bg-paper border border-rule text-ink text-sm rounded-md px-3 py-2 focus:outline-none focus:border-mark disabled:opacity-60 disabled:bg-paper-shade disabled:cursor-not-allowed'
export const LABEL_CLS = 'block text-xs font-bold text-ink mb-1.5'
export const HINT_CLS = 'text-[11px] text-ink-faint mt-1'
export const CARD_CLS = 'border border-rule bg-paper-raised rounded-card p-5'
export const CARD_TITLE_CLS = 'text-base font-bold text-ink border-b-2 border-ink pb-2 mb-4'

/** 결과 안내 상자 — 성공 / 주의 / 실패 */
export const NOTE_OK = 'border border-ok/30 bg-ok-soft rounded-card p-4 text-sm text-ok'
export const NOTE_WARN = 'border border-caution/30 bg-caution-soft rounded-card p-4 text-sm text-caution'
export const NOTE_INFO = 'border border-rule bg-paper-raised rounded-card p-4 text-sm text-ink-soft'
