/**
 * @파일: lib/trial-survey.ts
 * @설명: 무료 체험 설문의 선택지와 검사 규칙. 화면과 서버가 같은 규칙을 쓴다(서버가 다시 검사한다).
 *        선택 문항(부서명 · 주로 만드는 문서 · 오래 걸리는 업무 · 희망 PC 대수)은 선택 동의를 했을 때만 남긴다.
 *        「어디서 보셨나요?」는 처음 낼 때만 묻고, 답은 곳별 숫자만 올린다(누가 골랐는지 남기지 않는다. DB 080).
 *        순수 상수·함수만 둔다. 검사: node scripts/check-trial-survey.mjs
 */

/** 「기타」를 고르면 직접 입력 칸이 필수가 된다 */
export const OTHER = '기타'

export const ORG_TYPES = [
  '중앙부처', '광역지자체(시·도)', '기초지자체(시·군·구)', '읍·면·동 주민센터',
  '공사·공단', '출자·출연기관', '교육행정', OTHER,
] as const

export const DOC_TYPES = [
  '공문(협조·통보·보고 등)', '결과보고서', '회의록', '정산·지출 서류', '통계·실적',
  '인사·복무 서류', '보도자료', '민원 답변', OTHER,
] as const

export const PC_COUNTS = ['1대(개인)', '2~3대', '4~5대', '부서 전체'] as const

export const PC_ENVS = ['윈도우 (Windows)', '맥 (Mac)', '잘 모름'] as const
export const PC_ENV_MAC = PC_ENVS[1]

/** 지니워크를 본 곳. DB trial_source_counts의 줄 이름과 같아야 한다 */
export const SEEN_SOURCES = ['유튜브', '인스타그램', '네이버 검색', '블로그', '기사', '카페', '동료 추천', OTHER] as const

export const MAC_MESSAGE = '지니워크는 윈도우에서만 쓸 수 있습니다.'
export const NO_FEEDBACK_MESSAGE = '피드백을 남겨 주시는 분께만 체험판을 드립니다.'
export const FEEDBACK_FORM_URL = 'https://forms.gle/rbEoqvCKSQX2tsyb9'

/** 설문 답(확인된 이메일은 서버가 넣으므로 여기 없다) */
export interface SurveyInput {
  orgName: string
  orgType: string
  orgTypeOther: string
  department: string
  applicantName: string
  docTypes: string[]
  docOther: string
  hardestTask: string
  pcCount: string
  pcEnv: string
  feedbackAgreed: boolean | null
  /** 지니워크를 본 곳. ★ 신청 기록, 로그, 메일에 적지 말 것(숫자만 센다) */
  source: string
  privacyAgreed: boolean
  /** 선택 동의(제품 개선과 사용 안내). 하지 않아도 신청할 수 있다 */
  optionalAgreed: boolean
}

export type SurveyErrors = Partial<Record<keyof SurveyInput, string>>

/** 글 칸 값 정리: 문자열이 아니면 빈 값, 앞뒤 공백 제거 */
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * @함수명: validateSurvey
 * @설명: 설문 답을 정리하고 검사합니다. 브라우저가 보낸 값을 믿지 않으므로 모르는 선택지는 거절합니다.
 *        선택 동의가 없으면 선택 문항의 답을 여기서 비웁니다(서버도 이 함수를 거치므로 저장되지 않습니다).
 * @매개변수: raw - 화면 또는 요청에서 온 값 / askSource - 「어디서 보셨나요?」를 묻는지(처음 낼 때만 true). false면 답을 버린다
 * @반환값: 정리한 답과 칸별 오류(오류가 없으면 빈 객체)
 */
export function validateSurvey(raw: unknown, askSource: boolean): { value: SurveyInput; errors: SurveyErrors } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const optionalAgreed = r.optionalAgreed === true
  const picked: unknown[] = optionalAgreed && Array.isArray(r.docTypes) ? r.docTypes : []
  const optional = (v: unknown): string => (optionalAgreed ? text(v) : '')
  const value: SurveyInput = {
    orgName: text(r.orgName),
    orgType: text(r.orgType),
    orgTypeOther: text(r.orgTypeOther),
    department: optional(r.department),
    applicantName: text(r.applicantName),
    docTypes: DOC_TYPES.filter((d) => picked.includes(d)),
    docOther: optional(r.docOther),
    hardestTask: optional(r.hardestTask),
    pcCount: optional(r.pcCount),
    pcEnv: text(r.pcEnv),
    feedbackAgreed: typeof r.feedbackAgreed === 'boolean' ? r.feedbackAgreed : null,
    source: askSource ? text(r.source) : '',
    privacyAgreed: r.privacyAgreed === true,
    optionalAgreed,
  }
  // 고르지 않은 「기타」의 직접 입력은 버린다
  if (value.orgType !== OTHER) value.orgTypeOther = ''
  if (!value.docTypes.includes(OTHER)) value.docOther = ''

  const errors: SurveyErrors = {}
  const short = (key: 'orgName' | 'department' | 'applicantName' | 'orgTypeOther' | 'docOther') => {
    if (value[key].length > 100) errors[key] = '100자까지 쓸 수 있습니다.'
  }
  const need = (key: 'orgName' | 'applicantName' | 'orgTypeOther', empty: string) => {
    if (!value[key]) errors[key] = empty
    else short(key)
  }
  need('orgName', '소속 기관명을 써 주세요.')
  if (!(ORG_TYPES as readonly string[]).includes(value.orgType)) errors.orgType = '소속 유형을 골라 주세요.'
  if (value.orgType === OTHER) need('orgTypeOther', '소속 유형을 직접 써 주세요.')
  short('department')
  need('applicantName', '성함을 써 주세요.')
  short('docOther')
  if (value.hardestTask.length > 1000) errors.hardestTask = '1,000자까지 쓸 수 있습니다.'
  if (value.pcCount && !(PC_COUNTS as readonly string[]).includes(value.pcCount)) errors.pcCount = '사용 희망 PC 대수를 골라 주세요.'
  if (!(PC_ENVS as readonly string[]).includes(value.pcEnv)) errors.pcEnv = '사용하실 PC 환경을 골라 주세요.'
  else if (value.pcEnv === PC_ENV_MAC) errors.pcEnv = MAC_MESSAGE
  if (value.feedbackAgreed === null) errors.feedbackAgreed = '네 또는 아니오를 골라 주세요.'
  else if (!value.feedbackAgreed) errors.feedbackAgreed = NO_FEEDBACK_MESSAGE
  if (askSource && !(SEEN_SOURCES as readonly string[]).includes(value.source)) errors.source = '지니워크를 어디서 보셨는지 골라 주세요.'
  if (!value.privacyAgreed) errors.privacyAgreed = '필수 개인정보 수집·이용에 동의해 주세요.'
  return { value, errors }
}
