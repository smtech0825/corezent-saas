/**
 * @파일: products.ts
 * @설명: CoreZent 제품 데이터 정의
 *        제품 추가/수정 시 이 파일만 편집하면 됩니다.
 */

export type Category = 'chrome-extension' | 'desktop' | 'web-tool'
export type FilterCategory = 'all' | Category

export interface Product {
  id: string
  name: string
  category: Category
  tagline: string
  badge?: string
  features: string[]
  monthlyPrice: number
  /** 연간 결제 시 월 환산 가격 */
  annualMonthlyPrice: number
  /** 연간 결제 시 실제 청구 금액 (연 단위) */
  annualPrice: number
  lemonSqueezy: {
    monthly: string
    annual: string
  }
}

/** 카테고리 탭 표시 레이블 */
/** 다운로드 화면(/download)이 안내하는 제품 — 사이트가 지니워크 단일 제품이다(2026-12-09 전환).
 *  상품 상세의 [설치 파일 받기]·[무료 체험 신청]도 이 제품에만 붙는다(2026-12-14 수정계획 2-5) */
export const DOWNLOAD_PRODUCT_SLUG = 'geniework'

export const FILTER_LABELS: Record<FilterCategory, string> = {
  all: '전체',
  'chrome-extension': '크롬 확장 프로그램',
  desktop: '데스크톱',
  'web-tool': '웹 도구',
}

/** 카테고리 슬러그 → 한글 표시 라벨 (제품 카드 배지용) */
export const CATEGORY_LABELS: Record<string, string> = {
  desktop:            '데스크톱',
  'web-tool':         '웹 도구',
  web:                '웹',
  'chrome-extension': '크롬 확장 프로그램',
  mobile:             '모바일',
}

/** 상품 뱃지 색상 스타일 (blue/green/yellow) */
export const PRODUCT_BADGE_COLORS: Record<string, string> = {
  blue:   'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/20',
  green:  'text-[#34D399] bg-[#34D399]/10 border-[#34D399]/20',
  yellow: 'text-[#FBBF24] bg-[#FBBF24]/10 border-[#FBBF24]/20',
}

/** 뱃지 색상 스타일 */
export const BADGE_STYLES: Record<string, string> = {
  Popular:    'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/20',
  New:        'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  'Best Value': 'bg-amber-500/10 text-amber-400 border-amber-500/20',
}

/** 페이퍼(공문서) 테마 상품 뱃지 색상 — 퍼블릭 라이트 페이지 전용 */
export const PRODUCT_BADGE_COLORS_PAPER: Record<string, string> = {
  blue:   'text-pen bg-pen/5 border-pen/40',
  green:  'text-ok bg-ok-soft border-ok/40', // 상태 토큰(ok) — Tailwind 기본 팔레트 대신
  yellow: 'text-amber-700 bg-amber-50 border-amber-300',
}

/** 페이퍼 테마 카테고리 뱃지 — 퍼블릭 라이트 페이지 전용 */
export const CATEGORY_BADGE_PAPER: Record<string, string> = {
  desktop:            'bg-info-soft text-info border-info/40', // 보라색이 페이퍼 화면에서 튀어 토큰으로
  'web-tool':         'bg-pen/5 text-pen border-pen/40',
  web:                'bg-pen/5 text-pen border-pen/40',
  'chrome-extension': 'bg-amber-50 text-amber-700 border-amber-300',
  mobile:             'bg-ok-soft text-ok border-ok/40',
}

/** 카테고리 배지 색상 — admin/products와 동일한 팔레트 */
export const CATEGORY_BADGE: Record<string, string> = {
  desktop:            'bg-violet-400/10 text-violet-400 border-violet-400/20',
  'web-tool':         'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/20',
  web:                'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/20',
  'chrome-extension': 'bg-amber-400/10 text-amber-400 border-amber-400/20',
  mobile:             'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
}

// ─── 제품 목록 ───────────────────────────────────────────────────────────────

export const products: Product[] = [
  {
    id: 'geniepost-desktop',
    name: 'GeniePost',
    category: 'desktop',
    tagline: 'AI 기반 소셜 미디어 포스팅 도구',
    badge: 'Popular',
    features: [
      '쿼드 엔진 AI 생성: 4개의 프리미엄 AI 엔진으로 만드는 고품질 콘텐츠.',
      '풍부한 비주얼 통합: 게시물 1건당 최대 20장의 맞춤 이미지 지원.',
      '전략적 개인화: 톤과 타겟 독자를 자유롭게 설정한 맞춤형 콘텐츠.',
      '완벽한 자동화: 게시부터 검색 색인까지 전 과정 완전 자동화.',
    ],
    monthlyPrice: 6.99,
    annualMonthlyPrice: 5.75,   // $69/year ÷ 12
    annualPrice: 69,             // 연간 실제 청구 금액
    lemonSqueezy: {
      monthly: 'https://corezent.lemonsqueezy.com/checkout/buy/e2b21fc4-db33-4538-bc33-30c36686de28',
      annual:  'https://corezent.lemonsqueezy.com/checkout/buy/1bbe1f41-30eb-4caa-9474-ed8711b907ea',
    },
  },
]
