# CoreZent SaaS — 프로젝트 구조 & 데이터 흐름

> 마지막 업데이트: 2026-08-14
> 이 문서는 작업 완료 시마다 함께 업데이트됩니다. 변경 시 해당 섹션만 수정하세요.

CoreZent는 Next.js 15 App Router 기반의 **소프트웨어 판매 웹사이트**입니다. 자체 개발한 데스크톱/웹 앱(GeniePost 등)을 최종 사용자에게 직접 판매합니다 — B2B SaaS 도구가 아닙니다. 결제는 **Lemon Squeezy**, 데이터는 **Supabase**, 라이선스는 **제품별로 분리**(GeniePost=Google Sheets, GenieStock·GenieWork=각각 별도 Supabase 프로젝트)되어 본체 DB와 동기화됩니다.

---

## 0. 주요 의존성

| 패키지 | 버전 | 용도 |
|---|---|---|
| **next** | 15.5.14 | App Router, Turbopack, dev port 3003 |
| react / react-dom | ^19.0.0 | Renderer |
| typescript | ^5 | 타입 시스템 |
| tailwindcss | ^4 | 스타일 |
| **@supabase/ssr** | ^0.10.0 | 서버 컴포넌트/미들웨어용 Supabase 클라이언트 |
| @supabase/supabase-js | ^2.101.1 | 브라우저/서버 Supabase SDK |
| **googleapis** | ^171.4.0 | Google Sheets API + Google Indexing API (서비스 계정 JWT, `google.indexing()`) |
| **nodemailer** | ^8.0.4 | SMTP 메일 발송 (문의/주문확인/관리자 알림 이메일) |
| **@react-pdf/renderer** ⭐신규 | 4.6.0 | 견적서 PDF 생성(서버 전용) — 나눔고딕 TTF 임베드, `lib/quotation-pdf.tsx`가 `/api/admin/quotes/issue`에서 호출 |
| **botid** | ^1.5.11 | Vercel BotID — public POST 엔드포인트 봇 차단 |
| @vercel/analytics | ^2.0.1 | 페이지 뷰/이벤트 분석 |
| @vercel/speed-insights | ^2.0.0 | Real Experience Score 측정 |
| lucide-react / @tabler/icons-react / @radix-ui/react-icons | — | 아이콘 — `DynamicIcon`이 동적 import로 로드 (번들 크기 절감) |

---

## 1. 전체 폴더 구조

```
CoreZent_SaaS/
├── CLAUDE.md                  # AI 컨텍스트 가이드 (디자인 토큰·작업 규칙)
├── PROJECT_STRUCTURE.md       # 이 파일
├── next.config.ts             # withBotId 래핑 + (수정) `experimental.serverActions.bodySizeLimit` '6mb'(⭐신규 첨부 업로드 대응)
├── middleware.ts (src/)       # Supabase 세션 갱신 + /dashboard, /admin 보호
├── .env.example               # 환경변수 템플릿
│
├── src/
│   ├── app/                   # Next.js App Router
│   │   ├── page.tsx           # 랜딩 (Hero/Product/Pricing/HowItWorks/Features/Testimonials/FAQ/CTA) — theme-paper 적용
│   │   ├── layout.tsx         # 루트 레이아웃 + Noto_Serif_KR(--font-serif-kr) + Vercel Analytics + SpeedInsights
│   │   ├── globals.css        # 전역 스타일 + @theme (다크 토큰 유지) + 페이퍼 테마 토큰(paper/ink/rule/seal/pen) + fade-up/stamp 애니메이션
│   │   ├── robots.ts          # /robots.txt — `@/lib/site`의 SITE_URL 사용(Host 항상 www.corezent.com으로 정규화)
│   │   ├── sitemap.ts         # /sitemap.xml — 정적 공개 페이지 + 활성 상품 상세, SITE_URL 사용
│   │   │
│   │   ├── auth/              # Supabase Auth 화면
│   │   │   ├── login/         # 이메일+OAuth 로그인
│   │   │   ├── register/      # 회원가입 (inactive 재가입 차단)
│   │   │   ├── reset-password/   # 비밀번호 재설정 메일 요청
│   │   │   ├── update-password/  # 새 비밀번호 입력
│   │   │   └── _components/   # AuthBrand, AuthSocialButton
│   │   │
│   │   ├── dashboard/         # 사용자 영역 (로그인 필수)
│   │   │   ├── page.tsx       # 대시보드 홈
│   │   │   ├── licenses/      # 보유 라이선스 목록 (페이지네이션)
│   │   │   ├── billing/       # 구독/결제 내역 + 다운로드 버튼 + PaymentMethodButton.tsx(⭐신규 결제수단 변경)
│   │   │   ├── settings/      # 프로필·알림·계정 관리 + EmailChangeSection.tsx·settings-ui.tsx(⭐신규 이메일 변경 섹션 분리)
│   │   │   ├── support/       # 고객지원 티켓 + TicketForm.tsx(⭐신규 첨부·유형 폼)
│   │   │   └── _components/   # DashboardShell, DashboardSidebar
│   │   │
│   │   ├── admin/             # 관리자 영역 (role='admin' 필수)
│   │   │   ├── page.tsx       # 관리자 홈 + ChurnAnalysis
│   │   │   ├── users/         # 사용자 목록 + RoleSelect + query.ts·CsvExportButton.tsx(⭐신규 조회 단일 출처·서버 페이지네이션·CSV 내보내기)
│   │   │   ├── orders/        # 주문 테이블 + [id]/OrgInfoSection.tsx(⭐신규 기관 구매 정보 4칸 편집)
│   │   │   ├── quotes/        # ⭐신규 견적 요청 목록(quote_requests) + IssueQuoteForm.tsx(견적서 PDF 발급)
│   │   │   ├── products/      # 상품 CRUD + Changelog 관리
│   │   │   │   ├── ProductForm.tsx
│   │   │   │   ├── ChangelogSection.tsx
│   │   │   │   ├── changelog-actions.ts (server actions)
│   │   │   │   ├── new/page.tsx
│   │   │   │   └── [id]/edit/page.tsx
│   │   │   ├── licenses/      # 전체 라이선스 + Revoke
│   │   │   ├── support/       # 문의 답변
│   │   │   ├── settings/      # 시스템 설정 + ReindexPanel.tsx(검색엔진 색인 재요청 버튼) — SettingsClient.tsx에 ⭐신규 'company'(견적서 공급자 정보 7종)·'notify'(주문/티켓 알림 스위치) 섹션 추가
│   │   │   ├── content/       # 프론트엔드 CMS (10+ 섹션)
│   │   │   │   ├── hero/, cta/, features/, testimonials/, faq/
│   │   │   │   ├── guide/         # ⭐사용 설명서(/guide) — 원고 올리기·내려받기·장·절 고치기(edit/). guide_docs(076)·guide 보관함
│   │   │   │   ├── about/, how-it-works/, announcement/
│   │   │   │   ├── sections/  # 랜딩 섹션 표시/순서 토글
│   │   │   │   ├── partners/, pages/, tools/
│   │   │   └── _components/   # AdminShell, AdminSidebar
│   │   │
│   │   ├── api/               # Server routes
│   │   │   ├── auth/check-email/   # 회원가입 전 inactive 계정 차단
│   │   │   ├── contact/            # 비회원 문의 (rate limit + honeypot + BotID)
│   │   │   ├── quote/               # ⭐신규 기관 견적 요청 접수 — BotID + rate limit(contact와 공유) + honeypot, quote_requests 저장
│   │   │   ├── subscriptions/cancel/  # LS 구독 취소
│   │   │   ├── subscriptions/portal/  # ⭐신규 결제수단 변경(update_payment_method) 서명 주소 발급 — 24시간 유효, 매 호출 재발급(저장 안 함)
│   │   │   ├── webhooks/lemonsqueezy/ # LS 결제 이벤트 핸들러 (8종)
│   │   │   ├── license/            # ⭐ 데스크톱 앱이 호출 — product로 분기
│   │   │   │   ├── _lib.ts         # GeniePost(Google Sheets): findByKey, patchCell, isStopped/isExpired
│   │   │   │   ├── _lib_supabase.ts # GenieStock·GenieWork(별도 Supabase): findLicenseByKey, getHwidsForKey, registerHwid
│   │   │   │   ├── validate/       # POST { key, hwid } → 첫 활성화 OR 검증
│   │   │   │   ├── reset/          # POST { key } → HWID 초기화 (PC 교체)
│   │   │   │   └── upgrade/        # POST { key, hwid } → Pro 키 업그레이드
│   │   │   └── admin/
│   │   │       ├── licenses/revoke/   # DB + Sheets + LS 동시 비활성화
│   │   │       ├── settings/
│   │   │       ├── products/reorder/
│   │   │       ├── sections/{toggle,reorder}/
│   │   │       ├── seo/reindex/   # sitemap 전체(또는 지정 URL)를 IndexNow+Google Indexing에 제출 (requireAdmin)
│   │   │       ├── orders/org-info/  # ⭐신규 POST — 주문 기관 정보 4칸(기관명·사업자번호·담당자·세금계산서번호) 저장
│   │   │       └── quotes/issue/     # ⭐신규 POST — 견적서 PDF 발급(공급자 정보 검증 + react-pdf 렌더 + quote_issues 채번)
│   │   │
│   │   ├── pricing/           # 요금제 (DB 동적 + 카테고리 필터)
│   │   │   └── PricingClient.tsx
│   │   ├── product/           # 상품 목록 (More Info 아코디언)
│   │   │   └── ProductList.tsx
│   │   ├── changelog/         # 버전 히스토리 + 다운로드 링크
│   │   ├── activate/          # 시리얼 활성화 (ActivateClient)
│   │   ├── about/             # 회사 소개 (AboutBlockSlider)
│   │   ├── contact/           # 문의 (ContactForm + Wrapper)
│   │   ├── faq/               # FAQ
│   │   ├── security/          # ⭐신규 보안·개인정보 안내(신뢰 센터) — DB 미조회 정적 콘텐츠, 문구 근거는 지니워크 마스터 문서
│   │   ├── download/          # ⭐신규 지니워크 다운로드(2026-12-14) — 화면은 공개, 파일 주소는 로그인 회원만(changelogs 최신판 download_urls.windows). 제품 slug=lib/products DOWNLOAD_PRODUCT_SLUG
│   │   └── legal/             # 이용약관·개인정보·쿠키 정책
│   │
│   ├── components/
│   │   ├── ui/                 # ⭐ 공통 UI 프리미티브 (페이퍼 테마 표준) — GenieWork 재브랜딩 신규
│   │   │   ├── Button.tsx      # variant: primary/outline/ghost/danger, size: sm/md/lg, href 있으면 Link로 렌더
│   │   │   ├── Container.tsx   # width: text(max-w-3xl)/content(max-w-5xl)/wide(max-w-7xl) — 사이트 max-width 3종 통일
│   │   │   ├── Section.tsx     # Section + SectionHeader + FieldLabel export (공문서식 네모 칸 라벨)
│   │   │   ├── Card.tsx        # variant: solid/dashed(점선 — 출시예정 등)
│   │   │   ├── Input.tsx       # Input + Textarea + Field export (라벨+에러 래퍼)
│   │   │   └── Badge.tsx       # variant: pen/seal/ink/shade
│   │   ├── sections/          # 랜딩 섹션 (DB 데이터 렌더)
│   │   │   ├── HeroSection.tsx
│   │   │   ├── HeroDraftDemo.tsx      # ⭐신규 히어로 하단 초안 타이핑 데모 ('use client', prefers-reduced-motion 대응)
│   │   │   ├── StampSeal.tsx          # ⭐신규 직인(印) 스탬프 애니메이션 ('use client', IntersectionObserver 트리거)
│   │   │   ├── ProductSection.tsx     # Our Products 그리드
│   │   │   ├── PricingSection.tsx     # 가격 카드 (월/연 토글)
│   │   │   ├── HowItWorksSection.tsx
│   │   │   ├── FeaturesSection.tsx
│   │   │   ├── TestimonialsSection.tsx
│   │   │   ├── FAQSection.tsx
│   │   │   ├── CTASection.tsx
│   │   │   └── MetricsSection.tsx
│   │   ├── common/            # Toast, Pagination 등 공통 컴포넌트 + AttachmentField.tsx(⭐신규 첨부 UI — 비회원·고객 문의 공유)
│   │   ├── Navbar.tsx, Footer.tsx     # Navbar: fixed→sticky 전환, 페이퍼 테마 적용
│   │   ├── DynamicIcon.tsx    # lucide/tabler/radix 동적 import + 캐시
│   │   ├── Analytics.tsx      # GA/GTM 등 외부 스크립트 로더
│   │   └── CookieConsentBanner.tsx
│   │
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts      # 브라우저용 createClient
│   │   │   ├── server.ts      # 서버 컴포넌트용 (cookies)
│   │   │   └── admin.ts       # SERVICE_ROLE_KEY 어드민 클라이언트
│   │   ├── lemonsqueezy.ts    # verifyLSWebhook + buildCheckoutUrl + 타입
│   │   ├── sheets.ts          # ⭐ CoreZent 라이선스 시트 (LS 웹훅 동기화)
│   │   ├── email.ts           # nodemailer + HTML 템플릿
│   │   ├── admin-notify.ts    # ⭐신규(문서 반영) 관리자 알림 단일 창구 — `notifyAdmin`/`notifyNewOrder`/`notifyNewTicket`, front_settings notify_* 스위치·30분 중복 억제
│   │   ├── bank-transfer-license.ts # ⭐신규 계좌이체 지니워크 라이선스 자동 발급 — `confirmDepositAndIssue`(조건부 UPDATE로 1회만 발급·키 생성·본체 licenses·앱 DB 등록·안내 메일)·`resendBankTransferLicense`(새 키 없이 앱 등록 재확인+재발송). 서버 전용
│   │   ├── license-mail.ts    # ⭐신규 계좌이체 라이선스 한국어 안내 메일 — 키·만료일·시작 4단계·설치 링크(최신 변경 이력 download_urls.windows)·가이드 PDF 2개 첨부
│   │   ├── front-defaults.ts  # ⭐신규(문서 반영) 랜딩 문구(front_content) 한국어 예비값 단일 출처 — HeroSection·CTASection·Navbar·admin/content 편집기 공용
│   │   ├── contact-rate-limit.ts # ⭐신규 IP 분당 요청 제한 — `/api/contact`에서 이동, `/api/quote`와 카운터 공유(RPC `check_contact_rate_limit`)
│   │   ├── quote-constants.ts # ⭐신규 `QUOTE_MIN_PC`(=10) — 폼(QuoteForm)·API(/api/quote) 공용 단일 출처
│   │   ├── quotation-pdf.tsx  # ⭐신규 견적서 PDF 생성(@react-pdf/renderer, 서버 전용) — 나눔고딕 임베드 + 도장 PNG 합성
│   │   ├── cookies.ts         # UTM 데이터 read/write
│   │   ├── countries.ts       # 국가 목록
│   │   ├── attachment.ts      # ⭐신규 첨부 공용 상수·헬퍼 — `MAX_ATTACHMENT_SIZE`·`ALLOWED_ATTACHMENT_EXTENSIONS`·`safeDownloadName` 등. 중립 모듈('use client' 금지 — 서버가 값을 import해야 함)
│   │   ├── support-categories.ts # ⭐신규 고객지원 문의 유형 6종 단일 출처(`SUPPORT_CATEGORIES`) — 폼·관리자 화면·062 CHECK 제약이 공유
│   │   ├── products.ts        # 카테고리·뱃지 색상 상수 (다크용 + ⭐PRODUCT_BADGE_COLORS_PAPER/CATEGORY_BADGE_PAPER 페이퍼 전용 추가)
│   │   ├── site.ts            # ⭐신규 사이트 표준(canonical) URL 단일 출처 — `getSiteUrl()`/`SITE_URL`, apex→www 정규화. robots·sitemap·색인 제출이 공통 사용
│   │   └── seo/
│   │       └── indexing.ts    # ⭐신규 서버 전용 — `submitToIndexNow`/`submitToGoogleIndexing`/`submitUrlsToSearchEngines`
│   │
│   ├── assets/
│   │   ├── guides/           # 지니워크 빠른 시작 가이드(HTML 원본 + PDF) — 계좌이체 안내 메일 첨부. 사용 설명서는 첨부 대신 /guide·/manual 링크(2026-12-16). `outputFileTracingIncludes`에 confirm-deposit·admin/orders/[id] 두 경로 등록
│   │   └── quotation/         # ⭐신규 견적서 PDF 전용 자산 — next.config.ts `outputFileTracingIncludes`로 서버리스 번들에 명시 포함
│   │       ├── corp-stamp.png       # 투명 배경 법인 도장 PNG
│   │       └── fonts/
│   │           ├── NanumGothic-Regular.ttf
│   │           ├── NanumGothic-Bold.ttf
│   │           └── OFL.txt          # SIL Open Font License 1.1
│   │
│   ├── instrumentation-client.ts  # Vercel BotID 초기화
│   └── middleware.ts          # 세션 갱신 + 보호 라우트
│
├── supabase/
│   └── migrations/            # 001 ~ 062 (61개, 039 결번) — ⭐신규 062_support_attachments_category.sql(대표님 적용 대기, 060·061은 이전 라운드)
│
├── public/                    # 정적 자산 (favicon, og 이미지 등)
│   └── 5ae2e03853bc47f8a8569d00d31788d4.txt  # ⭐신규 IndexNow 키 소유 증명 파일 (내용=키값 그대로)
└── package.json
```

---

## 2. 기능별 핵심 파일

### 2.1 인증 (Supabase Auth)

| 역할 | 파일 |
|---|---|
| 미들웨어 (세션 갱신 + 보호) | [src/middleware.ts](src/middleware.ts) — `/dashboard`, `/admin` 비로그인 차단 + `return_to` 쿠키 |
| 로그인 화면 | [src/app/auth/login/LoginForm.tsx](src/app/auth/login/LoginForm.tsx) — 이메일 + 소셜 OAuth |
| 회원가입 | [src/app/auth/register/RegisterForm.tsx](src/app/auth/register/RegisterForm.tsx) |
| 비밀번호 재설정 요청 | [src/app/auth/reset-password/ResetPasswordForm.tsx](src/app/auth/reset-password/ResetPasswordForm.tsx) |
| 새 비밀번호 입력 | [src/app/auth/update-password/UpdatePasswordForm.tsx](src/app/auth/update-password/UpdatePasswordForm.tsx) |
| 회원가입 전 이메일 검증 | [src/app/api/auth/check-email/route.ts](src/app/api/auth/check-email/route.ts) — `profiles.status='inactive'` 차단 + BotID |
| 이메일 변경 확인 콜백 (수정) ⭐신규 | [src/app/auth/callback/route.ts](src/app/auth/callback/route.ts) — `type` 유니언에 `email_change` 추가. 처리 로직(`verifyOtp`)은 기존 그대로이며 타입만 확장, 대시보드 설정의 이메일 변경 확인 링크를 이 라우트가 그대로 받음 |
| 인증 오류 판정 확장 (수정) ⭐신규 | [src/lib/auth-error.ts](src/lib/auth-error.ts) — `isEmailInUse()` 추가. `EmailChangeSection`이 "이미 사용 중인 이메일" 오류를 원문(영문) 없이 한국어로 판정할 때 사용(§2.4) |

### 2.2 랜딩 페이지 (DB 동적 렌더)

| 역할 | 파일 |
|---|---|
| 메인 페이지 | [src/app/page.tsx](src/app/page.tsx) — Promise.all로 7개 테이블 병렬 조회, 섹션 visibility/order는 `front_sections` |
| 문구 예비값 단일 출처 ⭐신규(문서 반영) | [src/lib/front-defaults.ts](src/lib/front-defaults.ts) — `HERO_DEFAULTS`/`CTA_DEFAULTS`/`BANNER_DEFAULTS`. `front_content`에 값이 없을 때 HeroSection·CTASection·Navbar 배너가 쓰는 예비 문구이며, `admin/content/{hero,cta,announcement}` 편집기 초기값도 동일 객체를 재사용(두 곳이 달라지면 편집기 저장 한 번에 랜딩이 예비 문구로 덮이는 사고 방지). 클라이언트에서도 import되므로 서버 전용 코드 추가 금지 |
| Below-fold 섹션 lazy 로드 | `next/dynamic` 사용 — Hero만 정적 import, 나머지는 청크 분리 (1.35MB → 299KB) |
| Pricing 섹션 (다중 상품) | [src/components/sections/PricingSection.tsx](src/components/sections/PricingSection.tsx) — 1/2/3+ 그리드 자동 전환 |
| Product 섹션 | [src/components/sections/ProductSection.tsx](src/components/sections/ProductSection.tsx) — Coming Soon 플레이스홀더 자동 채움 |
| **공통 UI 프리미티브** ⭐신규 | [src/components/ui/](src/components/ui/) — `Button`(variant/size/href)·`Container`(width 3종)·`Section`+`SectionHeader`+`FieldLabel`·`Card`(solid/dashed)·`Input`+`Textarea`+`Field`·`Badge`(4 variant). 랜딩뿐 아니라 pricing·product·changelog·activate·contact·faq·about·legal·auth 등 전체 퍼블릭 페이지가 공용 |
| 히어로 보조 컴포넌트 ⭐신규 | [HeroDraftDemo.tsx](src/components/sections/HeroDraftDemo.tsx) — 초안 자동 타이핑 데모 · [StampSeal.tsx](src/components/sections/StampSeal.tsx) — 직인 스탬프 애니메이션(IntersectionObserver) |
| SEO 표준 URL / robots·sitemap ⭐신규 | [src/lib/site.ts](src/lib/site.ts) — `getSiteUrl()`/`SITE_URL` 단일 출처(env `NEXT_PUBLIC_SITE_URL`→`NEXT_PUBLIC_APP_URL`→폴백, apex→www 정규화). [src/app/robots.ts](src/app/robots.ts)·[src/app/sitemap.ts](src/app/sitemap.ts)가 공통 사용(Host·URL 표기 통일) |
| 회원 기관 정보·세금계산서 ⭐신규 | [src/lib/bizRegNo.ts](src/lib/bizRegNo.ts) — `normalizeBizRegNo`·`isValidBizRegNo`(국세청 체크디짓)·`formatBizRegNo` 단일 출처. 입력: [dashboard/settings/OrgProfileSection.tsx](src/app/dashboard/settings/OrgProfileSection.tsx) / 조회: [admin/users/[id]](src/app/admin/users/[id]/page.tsx) 읽기 전용 구역. 저장: `profiles.org_name`·`org_biz_reg_no`(숫자 10자리)·`org_contact_name`·`tax_invoice_email`(**마이그레이션 068** — 운영자 수동 적용). ⚠️ **`profiles.org_*`(회원이 저장한 기본값)와 `orders.org_*`(061, 그 주문의 확정값)는 별개** — 자동으로 옮겨가지 않는다. ⚠️ 관리자 상세에서는 반드시 **별도 조회**로 읽는다 — 기존 profile select에 합치면 068 미적용 시 조회 실패로 사용자 상세가 404가 된다. 068 미적용이면 양쪽 모두 구역만 숨긴다 |
| 설치파일 체크섬(SHA-256) ⭐신규 | [src/lib/checksum.ts](src/lib/checksum.ts) — `normalizeChecksum`(`sha256:` 접두어·공백 제거, 소문자화)·`SHA256_RE` 단일 출처. 편집기와 서버 액션이 같은 규칙을 써야 화면 통과/저장 거부가 갈리지 않는다. [src/lib/platforms.ts](src/lib/platforms.ts) — 플랫폼 키·표시 이름 단일 출처(기존 3곳 중복 통합). [src/components/common/ChecksumList.tsx](src/components/common/ChecksumList.tsx) — 표시 공용(대시보드 라이선스·공개 변경 이력). ⚠️ **다운로드 주소가 없는 플랫폼의 체크섬은 저장·표시하지 않는다** — 어느 파일 해시인지 알 수 없는 값이 남는다. 저장 위치는 기존 `changelogs.checksums`(006, 마이그레이션 불필요) |
| 보안·개인정보 안내 ⭐신규 | [src/app/security/page.tsx](src/app/security/page.tsx) — 기관 보안 검토용 신뢰 센터. ⚠️ 「외부 전송 없음」 금지 — **당사 서버 무전송**과 **AI 회사로 가린 글자 전송**을 반드시 나눠 적는다. 가리지 않는 항목(주소·금액·이름·계좌)까지 밝히는 것이 이 페이지의 요점. 근거는 `prompts/지니워크_제품정보_마스터.md` §3-4·§5와 [/api/license/validate](src/app/api/license/validate/route.ts)가 실제로 받는 필드(`key`·`hwid`·`product`뿐). 진입: 푸터 '자료' 그룹 · [/public-sector](src/app/public-sector/page.tsx) 보안 섹션 말미(자세한 설명은 이쪽 한 곳에만 둔다) |
| 소셜 미리보기 이미지(og:image) ⭐신규 | [src/lib/og-image.tsx](src/lib/og-image.tsx) — `renderOgImage({title, subtitle})` 단일 출처(1200×630, 페이퍼 톤). 적용: [app/opengraph-image.tsx](src/app/opengraph-image.tsx)(기본, 하위 전 페이지 상속) · [security](src/app/security/opengraph-image.tsx) · [public-sector](src/app/public-sector/opengraph-image.tsx). 한글은 견적서와 같은 나눔고딕(OFL) TTF를 fs로 읽는다. ⚠️ **opengraph-image.tsx를 새로 추가하면 next.config.ts `outputFileTracingIncludes`에 그 경로를 반드시 추가** — 빠뜨리면 로컬은 멀쩡하고 운영에서만 한글이 사라진다. 폰트 읽기 실패 시 브랜드만 남기고 이미지는 계속 나간다. ⚠️ 생성기는 조각(Fragment)으로 묶은 자식의 세로 배치를 잃는다 — 직속 자식으로 둘 것. 줄바꿈은 `
` 분할로 직접 그린다 |
| SEO 구조화 데이터(JSON-LD) ⭐신규 | [src/lib/jsonld.tsx](src/lib/jsonld.tsx) — `JsonLd`(`<script type="application/ld+json">`, `<` 이스케이프로 태그 끊김·XSS 차단) + 스키마 조립기 `organizationJsonLd`·`websiteJsonLd`·`productJsonLd`(가격 1개=Offer / 2개↑=AggregateOffer, KRW 정수 그대로)·`faqJsonLd`·`breadcrumbJsonLd`·`articleJsonLd`. 빈 값 키는 `compact()`가 제거. 적용: [홈](src/app/page.tsx)(Organization+WebSite, `front_settings`의 `company_*`·`site_name`·`support_email` 재사용) · [상품 상세](src/app/product/[slug]/page.tsx)(Product+SoftwareApplication·Breadcrumb·상품 FAQ) · [FAQ](src/app/faq/page.tsx)(FAQPage) · [블로그 상세](src/app/blog/[slug]/page.tsx)(BlogPosting+Breadcrumb). 리치 HTML 설명은 `richToPlainText`로 평문화 후 주입 |

> **테마 이원화 (GenieWork 재브랜딩)**: 퍼블릭 페이지(`/`·`/pricing`·`/product`·`/changelog`·`/activate`·`/contact`·`/faq`·`/about`·`/legal`·`/auth/*`)는 각 페이지 루트에 `theme-paper bg-paper text-ink` 클래스를 적용한 **페이퍼(라이트, 공문서) 테마**. `/dashboard`·`/admin`은 기존 **다크 테마**를 그대로 유지(변경 없음). `globals.css`에 두 테마 토큰이 공존(`--color-bg` 등 다크 + `--color-paper`/`--color-ink`/`--color-rule`/`--color-seal`/`--color-pen` 등 페이퍼), `@theme inline`으로 `layout.tsx`의 `Noto_Serif_KR`(`--font-serif-kr`)을 `font-serif` 유틸리티에 연결. 다크·페이퍼 양쪽에서 쓰이는 공통 컴포넌트는 `.theme-paper` 조상 셀렉터로 색상만 override. `Navbar`는 `fixed`→`sticky`로 전환.

### 2.3 관리자 (Admin Console)

| 역할 | 파일 |
|---|---|
| 레이아웃 + 권한 검증 | [src/app/admin/layout.tsx](src/app/admin/layout.tsx) — `profiles.role='admin'` 검증 (admin 클라이언트 사용). ★ 틀의 확인만으로는 화면이 보호되지 않는다(메뉴 이동·화면 부분 요청 때 layout은 실행되지 않음) — 서버에서 데이터를 읽는 관리자 화면은 기본 함수 맨 앞에서 `await requireAdminPage()`([src/lib/require-admin.ts](src/lib/require-admin.ts), 실패 시 /dashboard)를 부른다. `node scripts/check-admin-page-guards.mjs`가 빠진 화면을 찾는다(2026-12-09 22곳 보강) |
| 관리자 홈 | [src/app/admin/page.tsx](src/app/admin/page.tsx) + [ChurnAnalysis.tsx](src/app/admin/ChurnAnalysis.tsx) |
| 사용자 관리 (수정 — 서버 페이지네이션 전환) | [src/app/admin/users/page.tsx](src/app/admin/users/page.tsx) — 20명/page 서버 페이지네이션(query.ts 사용) + [UserTable.tsx](src/app/admin/users/UserTable.tsx) + [RoleSelect.tsx](src/app/admin/users/RoleSelect.tsx) |
| 사용자 목록 조회 단일 출처 ⭐신규 | [src/app/admin/users/query.ts](src/app/admin/users/query.ts) — `fetchUserList()`. 목록 화면(page.tsx)과 CSV 내보내기(actions.ts)가 같은 검색(이름 ilike + 이메일 부분일치 합집합)·정렬 조건을 공유(서버 전용, 클라이언트 import 금지). 이메일은 `auth.admin.listUsers` 1페이지(1000명)까지만 |
| 사용자 목록 CSV 내보내기 ⭐신규 | [src/app/admin/users/CsvExportButton.tsx](src/app/admin/users/CsvExportButton.tsx) + [actions.ts](src/app/admin/users/actions.ts)의 `exportUsersCsv()` — 확인 모달(개인정보 반출 재확인) → `admin_activity_log`에 반출 기록이 먼저 성공해야만 CSV 생성(기록 실패 시 내보내기 자체를 거부). 칸은 이름·이메일·역할·상태·가입일 5개뿐(비밀번호·토큰·정산 계좌 제외), UTF-8 BOM + 엑셀 수식 인젝션 방어(`=,+,-,@` 시작 값에 `'` 접두), 조회 상한(기본 1,000행)에 걸리면 잘라 내보내지 않고 거부 |
| 주문 | [src/app/admin/orders/page.tsx](src/app/admin/orders/page.tsx) + [OrderTable.tsx](src/app/admin/orders/OrderTable.tsx) |
| 주문 상세 — 기관 구매 정보 ⭐신규 | [src/app/admin/orders/[id]/OrgInfoSection.tsx](src/app/admin/orders/[id]/OrgInfoSection.tsx) — 기관명·사업자등록번호·담당자·세금계산서 발급번호 4칸(전부 선택 입력) 편집. API: [src/app/api/admin/orders/org-info/route.ts](src/app/api/admin/orders/org-info/route.ts) (`requireAdmin`, `orders` 4컬럼만 UPDATE, 061 미적용은 원인 구분 안내) |
| 견적 요청 목록·PDF 발급 ⭐신규 | [src/app/admin/quotes/page.tsx](src/app/admin/quotes/page.tsx) — `quote_requests` 아코디언 목록(문의 목록과 동일 UI 패턴) + [IssueQuoteForm.tsx](src/app/admin/quotes/IssueQuoteForm.tsx)(상품 옵션·수량 선택 후 발급). API: [src/app/api/admin/quotes/issue/route.ts](src/app/api/admin/quotes/issue/route.ts) — 공급자 정보 7항목 검증 → `@react-pdf/renderer`로 PDF 생성 → `quote_issues` 채번 저장 → 요청 상태 `quoted` 갱신 |
| 상품 CRUD | [src/app/admin/products/ProductForm.tsx](src/app/admin/products/ProductForm.tsx) — 가격 플랜 다중 입력 + 태그 + 기능 카드 + Changelog 통합 |
| Changelog | [src/app/admin/products/ChangelogSection.tsx](src/app/admin/products/ChangelogSection.tsx) + [changelog-actions.ts](src/app/admin/products/changelog-actions.ts) — 버전·다운로드 URL·릴리스 노트 4분류 |
| 라이선스 관리 | [src/app/admin/licenses/LicenseTable.tsx](src/app/admin/licenses/LicenseTable.tsx) — 검색/필터/Revoke (DB + Sheets + LS 동시 비활성화) |
| 개인 라이선스(앱 DB 원격 관리) ⭐신규 | [src/app/admin/gw-keys/](src/app/admin/gw-keys/) — **지니워크 라이선스 DB(`GW_SUPABASE_*`)의 `license_keys` 표**를 그대로 보여 주고 고친다(지니스톡 제외). `page.tsx` 목록(11칸 전부 + 등록 PC 수 + 기관명, 서버 검색·필터·쪽 나누기) · `new/` 1~100개 한 번에 발급(`new/actions.ts`의 `bulkIssueKeys`, 배열 한 문장 INSERT — 화면이 발급마다 붙이는 요청 번호를 작업 기록에서 찾아 같은 요청의 두 번째 처리를 거부한다) · `[id]/` 수정(`actions.ts`의 `updateKey` — 메일·PC 수·만료일·사용 여부·plan)과 등록 PC 초기화(`resetKeyHwids`). 주소에는 키 대신 `license_keys.id`만 싣는다 — 목록 검색도 `search-actions.ts`(개인·기관 공용 서버 기능)가 받아, 검색어가 키 전체와 같으면 상세 화면으로 바로 보낸다(키가 아닌 검색어만 `?q=`로). `_lib/gwDb.ts`·`_lib/keyContext.ts`는 `server-only`(브라우저 쪽 파일이 끌어오면 빌드 실패). CSV 칸 만들기는 공용 [src/lib/csv.ts](src/lib/csv.ts)(회원 목록 반출과 함께 씀). 규칙은 `_lib/keyRules.ts`(날짜 = 한국 그날 23:59:59, 검사: `node scripts/check-license-rules.mjs`), 연결 판정은 `_lib/keyContext.ts`(기관 키·카드 구독 키는 PC 수·만료일 잠금 — 서버에서도 막는다). 중지·다시 사용은 본체 `licenses.status`(revoked/active)를 먼저 맞춘 뒤 앱 DB를 쓴다. DB 구조는 바꾸지 않는다(값만) |
| 기관 라이선스(앱 DB 원격 관리) ⭐신규 | [src/app/admin/gw-orgs/](src/app/admin/gw-orgs/) — 같은 DB의 **`gw_org_licenses` 표**(22칸 전부). `page.tsx` 목록(키의 tier·만료가 계약 값과 어긋나면 「계약과 다름」 표시) · `new/` 같은 계약 조건으로 기관 1~100곳 발급(`bulkIssueOrgs` — 기관마다 DB 함수 `issue_org_license` 1회, 첫 실패에서 멈추고 남은 기관명 반환) · `[id]/` 전 칸 수정(`updateOrg`). 검증·검산·값 해석은 기관 발급 정본([org-license/_lib/orgLicenseSql.ts](src/app/admin/org-license/_lib/orgLicenseSql.ts))을 import만 한다(수정 금지). 추가 패키지 두 칸을 손대면 충전(`extra_base_month` = 한국 이번 달), 저장 뒤 키의 `tier`(PC 수+'pc')·`expires_at`·`buyer_email`을 계약 값에 맞춘다. 기관 키 만료는 `keyRules.kstEndOfDayIso` = **종료일 밤 23:59:59 한국 시간** — 발급 DB 함수 `issue_org_license`도 같은 값을 넣는다(2026-12-08 `license-migrations/009_geniework_org_expiry_kst.sql`로 함수와 기존 10줄을 바로잡음. 그 전에는 세션 시간대 때문에 종료일 다음 날 17:59:59였다). `/admin/org-license`의 「복사용 SQL」(`orgLicenseSql.ts`)과 정본 HTML의 같은 줄도 같은 날 같은 식으로 고쳤다 — 정본 HTML·이식본이 글자 단위로 같은지는 `node scripts/check-org-license-sql.mjs`(정본 스크립트를 그대로 돌려 SQL 3벌 대조)로 확인한다. 여러 곳 발급은 같은 기관명이 이미 있으면 거부한다(응답 끊김 뒤 재실행 시 중복 발급 방지). `updated_at`은 트리거가 없어 코드가 직접 넣는다. 기존 1곳 발급 화면 `/admin/org-license`는 그대로 |
| 문의 답변 | [src/app/admin/support/[id]/ReplyForm.tsx](src/app/admin/support/[id]/ReplyForm.tsx) |
| 문의 목록·상세 — 유형·첨부 (수정) ⭐신규 | [src/app/admin/support/page.tsx](src/app/admin/support/page.tsx) · [\[id\]/page.tsx](src/app/admin/support/[id]/page.tsx) — 목록·상세에 문의 유형(`supportCategoryLabel`, [lib/support-categories.ts](src/lib/support-categories.ts)) 표시. 상세 화면은 답글 첨부를 1시간 유효 서명 URL(`createSignedUrl`, 다운로드 파일명은 `safeDownloadName`)로 제공. `category`/`attachment_*` 칸이 없는 구DB(062 미적용)에서는 칸 없이 자동 폴백 조회 |
| **콘텐츠 CMS** | [src/app/admin/content/](src/app/admin/content/) — 10+ 섹션 인라인 편집기 (Hero/CTA/Features/Testimonials/FAQ/About/HowItWorks/Announcement/Sections/Partners/Pages/Tools) |
| 검색엔진 색인 재요청 | [src/app/admin/settings/ReindexPanel.tsx](src/app/admin/settings/ReindexPanel.tsx) — `admin/settings` 페이지에서 SettingsClient 아래 렌더, 버튼 클릭 시 sitemap 전체(또는 지정) URL을 IndexNow+Google Indexing에 제출. API: [src/app/api/admin/seo/reindex/route.ts](src/app/api/admin/seo/reindex/route.ts) (`requireAdmin` + [src/lib/seo/indexing.ts](src/lib/seo/indexing.ts)) |
| 시스템 설정 — 견적서 공급자 정보·알림 스위치 ⭐신규 | [src/app/admin/settings/SettingsClient.tsx](src/app/admin/settings/SettingsClient.tsx) — 기존 `/api/admin/settings`(공용 key-value 저장 API, 신규 라우트 아님) 그대로 사용해 섹션만 2개 추가: `company`(견적서에 인쇄되는 공급자 정보 7종 — 상호·사업자번호·대표자·주소·업태·종목·전화, 하나라도 비면 견적서 발급이 차단됨) · `notify`(`notify_new_order`/`notify_new_ticket` 관리자 알림 켬/끔, 미설정 시 기본 켜짐) |

### 2.4 사용자 대시보드

| 역할 | 파일 |
|---|---|
| 레이아웃 + 사이드바 | [src/app/dashboard/layout.tsx](src/app/dashboard/layout.tsx) + [DashboardShell.tsx](src/app/dashboard/_components/DashboardShell.tsx) |
| 대시보드 홈 | [src/app/dashboard/page.tsx](src/app/dashboard/page.tsx) |
| 라이선스 목록 | [src/app/dashboard/licenses/page.tsx](src/app/dashboard/licenses/page.tsx) — 서버 페이지네이션 (10개/page), 구독 만료일은 `subscriptions.current_period_end` 우선 |
| 라이선스 키 복사 (정정 — `LicenseCopyButton`은 삭제됨, 공용 `CopyButton`으로 통합) | [src/components/common/CopyButton.tsx](src/components/common/CopyButton.tsx) — `dashboard/licenses/page.tsx`가 사용, 앞 8자만 표시하고 전체 키는 복사 버튼으로만 제공 |
| 결제/구독 (수정) | [src/app/dashboard/billing/page.tsx](src/app/dashboard/billing/page.tsx) + [BillingSubscriptionSection.tsx](src/app/dashboard/billing/BillingSubscriptionSection.tsx) + [DownloadButton.tsx](src/app/dashboard/billing/DownloadButton.tsx) + [BillingTable.tsx](src/app/dashboard/billing/BillingTable.tsx)(`lsSubscriptionId` 있으면 상태 무관 결제수단 변경 버튼 노출) |
| 결제수단 변경 ⭐신규 | [src/app/dashboard/billing/PaymentMethodButton.tsx](src/app/dashboard/billing/PaymentMethodButton.tsx) — 클릭마다 `/api/subscriptions/portal`에서 새 서명 주소를 받아 같은 탭에서 결제사 화면으로 이동(§2.6) |
| 설정 (수정) | [src/app/dashboard/settings/page.tsx](src/app/dashboard/settings/page.tsx) — 프로필·국가·탈퇴, 이메일 변경 칸을 제거하고 `EmailChangeSection`으로 분리 배치 |
| 이메일 변경 ⭐신규 | [src/app/dashboard/settings/EmailChangeSection.tsx](src/app/dashboard/settings/EmailChangeSection.tsx) — Supabase Auth `updateUser({email})` 확인 메일 방식(링크를 눌러야 실제 반영, 즉시 변경 아님), 확인 대기 중 주소 표시, LS(결제사) 등록 주소는 여기서 못 바꾼다는 안내 포함. 공용 서브 컴포넌트 [settings-ui.tsx](src/app/dashboard/settings/settings-ui.tsx)(`FormField`/`SubmitButton`/`inputCls`)를 page.tsx 하단에서 분리해 공유(설정 화면 계열 전용, 전역 공용 아님) |
| 고객지원 (수정) | [src/app/dashboard/support/page.tsx](src/app/dashboard/support/page.tsx) + [TicketList.tsx](src/app/dashboard/support/TicketList.tsx) — `submitTicket()` 서버 액션이 첨부 업로드→티켓 INSERT→본문(첫 답글) INSERT 순으로 처리(업로드 실패는 조기 반환, 본문 저장 실패 시 방금 만든 티켓·업로드 파일을 보상 삭제), 티켓 생성 시 `notifyNewTicket()`(`lib/admin-notify.ts`)을 `after()`로 호출, 같은 계정 30분 내 반복 제출은 알림 억제 |
| 문의 폼 (첨부·유형) ⭐신규 | [src/app/dashboard/support/TicketForm.tsx](src/app/dashboard/support/TicketForm.tsx) — 제목·문의 유형(`SUPPORT_CATEGORIES`)·우선순위·내용·첨부(공용 [AttachmentField](src/components/common/AttachmentField.tsx), 5MB + 허용 확장자만) 폼. 서버 액션 결과값으로 실패 사유를 화면에 표시(기존엔 실패해도 무음). 첨부 실체는 비공개 버킷 `support-attachments`(062 필요 — 미적용 DB에서는 유형 저장 생략·첨부는 실패 안내로 우아하게 폴백) |

### 2.5 라이선스 시스템 (⭐ 핵심)

라이선스 검증 저장소는 **제품별로 분리**되어 있습니다 (`validate/route.ts`가 `product`로 분기):

| 제품 | 저장소 | 환경변수 | 검증 헬퍼 |
|---|---|---|---|
| **GeniePost** (기본/`product` 미지정) | Google Sheets | `GOOGLE_SHEET_ID` + `GOOGLE_SHEET_TAB` | [_lib.ts](src/app/api/license/_lib.ts) — HWID C·F열 |
| **GenieStock** | 별도 Supabase 프로젝트 | `LICENSE_SUPABASE_URL` + `LICENSE_SUPABASE_SERVICE_ROLE_KEY` | [_lib_supabase.ts](src/app/api/license/_lib_supabase.ts) — `license_keys`/`hwid_mapping`, 티어별 다중 PC |
| **GenieWork** | 별도 Supabase 프로젝트 (GenieStock과 분리) | `GW_SUPABASE_URL` + `GW_SUPABASE_SERVICE_ROLE_KEY` | [_lib_supabase.ts](src/app/api/license/_lib_supabase.ts) |
| **CoreZent 동기화 시트** | Google Sheets (LS 웹훅 전용) | `GOOGLE_SHEETS_SPREADSHEET_ID` + `GOOGLE_SHEETS_TAB_NAME` | [sheets.ts](src/lib/sheets.ts) — 결제 시 행 추가/만료 동기화 |

> ⚠️ 세 검증 경로 모두 응답 shape가 동일해 앱 코드 변경 불필요. GeniePost(Sheets) 경로는 코드상 **수정 금지** 표시.
> ⚠️ GenieStock·GenieWork 라이선스 DB 스키마는 `supabase/license-migrations/`에 별도로 있음 (본체 `supabase/migrations/`와 별개).

**GenieWork 테스터 AI 프록시** (GW_SUPABASE 전용 — 마이그레이션 005~007 + Edge Function):

테스터 키(`test*`)의 AI 호출을 서버가 대리하며 **라이선스별 USD 한도**를 강제합니다. 진짜 AI 제공사 키는 Edge Function secret(`ANTHROPIC_API_KEY`)에만 존재하고 클라/응답/로그에 절대 노출되지 않습니다.

| 구성 | 내용 |
|---|---|
| Edge Function | [supabase/functions/tester-ai-proxy/index.ts](supabase/functions/tester-ai-proxy/index.ts) — `gate → count_tokens → reserve → generate → settle/release` |
| 테이블 (005) | `tester_budget`(키별 `usd_cap`/`usd_spent`) · `tester_usage_log`(콜 로그) · `tester_model_price`(model→단가) · `license_program_config.tester_default_usd_cap`(기본 5.00) |
| 테이블 (007) | `tester_reservation`(콜별 hold 원장 — open/settled/released) |
| RPC | `tester_ai_gate`(006) · `tester_ai_reserve`/`tester_ai_settle`/`tester_ai_release`/`tester_ai_sweep_stale_reservations`(007) — 전부 `service_role` 전용, 키 단위 advisory lock으로 **cost는 DB 단가로만 계산**·**cap 하드 보장**(사전예약→정산으로 동시성 오버슈트 차단) |
| 한도 변경(무재배포) | 전역 `UPDATE license_program_config SET tester_default_usd_cap=N` / 키별 `tester_budget.usd_cap` |
| 에러코드 | `NOT_TESTER`·`INACTIVE`·`TESTER_BUDGET_EXCEEDED`·`TESTER_BUDGET_INSUFFICIENT`·`PRICE_NOT_CONFIGURED`·`PROVIDER_ERROR` 등 |

| 역할 | 파일 |
|---|---|
| **LS 웹훅 → CoreZent 시트 동기화** | [src/lib/sheets.ts](src/lib/sheets.ts) — `appendLicenseRow` / `updateLicenseExpiry` / `updateLicenseStatus` (A이메일/B시리얼/C HWID/D만료일/E상태/F=D-TODAY()/G Pro) |
| **앱이 호출하는 라이선스 API** | GeniePost: [_lib.ts](src/app/api/license/_lib.ts) (`findByKey`/`patchCell`/`isStopped`/`isExpired`/`calcRemainingDays`) · GenieStock·GenieWork: [_lib_supabase.ts](src/app/api/license/_lib_supabase.ts) (`findLicenseByKey`/`getHwidsForKey`/`registerHwid`) |
| validate (앱 첫 실행) | [src/app/api/license/validate/route.ts](src/app/api/license/validate/route.ts) — `{key, hwid, product?}` → `product`로 분기. GeniePost: HWID 빈칸이면 첫 활성화(C+F열); GenieStock·GenieWork: Supabase `hwid_mapping`에 등록(티어별 다중 PC). 응답 shape 동일 |
| reset (PC 교체) | [src/app/api/license/reset/route.ts](src/app/api/license/reset/route.ts) — `{key}` → C열(HWID) 빈값 + F열 'ready' (현재 HWID 대조 X — 오프라인 PC 교체 지원) |
| upgrade (Lite→Pro) | [src/app/api/license/upgrade/route.ts](src/app/api/license/upgrade/route.ts) — 새 키 검증 + HWID 미바인딩 시 자동 바인딩 |
| 관리자 Revoke | [src/app/api/admin/licenses/revoke/route.ts](src/app/api/admin/licenses/revoke/route.ts) — DB `status='revoked'` + 시트 E열 '중지' + LS API deactivate (선택) |
| 사용자 직접 활성화 | [src/app/activate/ActivateClient.tsx](src/app/activate/ActivateClient.tsx) |

> **두 가지 라이선스 발급 방식** (메모리: `project_license_types.md`):
> - GeniePost 일반: 자체 시리얼키 생성 (`generateSerialKey`)
> - GeniePost Pro + 신규 상품: Lemon Squeezy 자동 발급 키 (`fetchLsLicenseKey`)

### 2.6 결제 (Lemon Squeezy)

| 역할 | 파일 |
|---|---|
| 헬퍼 | [src/lib/lemonsqueezy.ts](src/lib/lemonsqueezy.ts) — `verifyLSWebhook` (HMAC-SHA256), `buildCheckoutUrl` (custom_data 주입), `generateSerialKey`, `fetchLsLicenseKey`, 타입 정의 |
| 웹훅 핸들러 | [src/app/api/webhooks/lemonsqueezy/route.ts](src/app/api/webhooks/lemonsqueezy/route.ts) — 8개 이벤트 처리, `order_created`(카드) 시 `notifyNewOrder` 호출 |
| 구독 취소 | [src/app/api/subscriptions/cancel/route.ts](src/app/api/subscriptions/cancel/route.ts) — LS API PATCH + DB 동기화 |
| 결제수단 변경 ⭐신규 | [src/app/api/subscriptions/portal/route.ts](src/app/api/subscriptions/portal/route.ts) — LS `update_payment_method`(결제수단 변경 전용 화면) 서명 주소 발급. RLS 클라이언트로 본인 구독 조회 + `user_id` 이중 확인 → LS API `GET /v1/subscriptions/{id}`(`cache: 'no-store'`) → `attributes.urls.update_payment_method` 반환. 주소는 24시간만 유효해 DB에 저장하지 않고 매 호출 재발급. **고객 포털 전체(customer_portal)가 아닌 이 화면만 여는 이유**: 포털에서는 요금제 변경이 가능한데 웹훅이 플랜 변경을 반영하지 못해 결제사와 상태가 어긋나기 때문(플랜 변경 동기화는 별도 라운드) |
| 관리자 새 주문 알림 ⭐신규(문서 반영) | [src/lib/admin-notify.ts](src/lib/admin-notify.ts) — `notifyNewOrder()`. 카드 결제는 위 웹훅에서, 계좌이체는 `api/orders/bank-transfer/route.ts`에서 호출(입금 확인·라이선스 수동 발급 필요 문구 포함). 받는 주소는 `front_settings.support_email`, 켬/끔은 `notify_new_order`(기본 켜짐), 같은 주문 재발송은 30분 억제 |
| 기관 구매 정보 ⭐신규 | `orders.org_name`/`org_biz_reg_no`/`org_contact_name`/`tax_invoice_no`(전부 nullable) — 관리자 주문 상세에서만 입력(§2.3 참조), 결제·라이선스 발급 로직에는 영향 없음 |

**처리 이벤트**:
- `order_created` → orders + licenses 생성, 시트 행 추가, 주문확인 메일
- `subscription_created` → subscriptions 행 생성
- `subscription_updated` → 구독 상태/만료일 갱신 + `license.expires_at` 동기화. **회수된 키(`licenses.status='revoked'`)는 건너뛴다** — 본체·앱 DB·시트 어느 쪽도 다시 켜거나 만료일을 늘리지 않는다(관리자가 중지한 키를 갱신 통지가 되살리지 않게). `subscription_expired`·`subscription_payment_failed`도 회수 표시를 `expired`로 덮지 않는다(`.neq('status','revoked')`). 관리자가 구독 키를 다시 켜면 `updateKey`가 만료일을 구독의 `current_period_end`로 맞추고, 본체 상태가 `expired`인데 만료일이 남았으면 `active`로 되돌린다. 이 세 이벤트의 본체 `licenses` UPDATE가 실패하면 나머지 동기화(앱 DB·시트·플랜 변경·커미션 반전)를 끝낸 뒤 맨 끝에서 예외 → 500 → LS 재전송(예전에는 실패를 확인하지 않았다)
- `subscription_cancelled` → 구독 상태만 취소로 표시(라이선스는 결제 기간 끝까지 유지) / `subscription_expired` → 라이선스 expired + 시트 '중지'
- `subscription_payment_failed` → 라이선스 expired + 시트 '중지'
- `subscription_paused` / `subscription_unpaused` → 일시정지/해제
- `order_refunded` → 라이선스 revoked
- `subscription_payment_success` → 갱신 결제 처리 / `subscription_payment_refunded` → 갱신 커미션 반전만(라이선스 유지, 즉시 끊기는 관리자 「회수」)
- `license_key_created` → LS 라이선스 키 기록(GenieWork는 stub을 is_active=false로 넣고 발급 때 켬)

### 2.7 비회원 문의 (Contact)

| 역할 | 파일 |
|---|---|
| API | [src/app/api/contact/route.ts](src/app/api/contact/route.ts) — BotID + Rate Limit (1분 3회 IP, Supabase RPC 공유 카운터) + Honeypot + 5MB 첨부 + DB 저장 + 이메일 발송 |
| 폼 (수정 — 첨부 UI 공용화) | [src/app/contact/ContactForm.tsx](src/app/contact/ContactForm.tsx) + [ContactFormWrapper.tsx](src/app/contact/ContactFormWrapper.tsx) — 첨부 칸을 공용 부품 `AttachmentField`로 교체(모양·문구·5MB 제한·동작 전부 동일, 무변화) |
| 첨부 UI 공용화 ⭐신규 | [src/components/common/AttachmentField.tsx](src/components/common/AttachmentField.tsx) — 드래그&드롭 첨부 칸. 비회원 `ContactForm`에 있던 것을 추출해 대시보드 `TicketForm`(§2.4)과 공유(사본 금지). 상수·검증 헬퍼는 [src/lib/attachment.ts](src/lib/attachment.ts)(중립 모듈, `'use client'` 금지 — 서버가 값을 import해야 하므로). 파일 저장·형식 차단은 각 제출 경로의 서버가 담당(부품은 크기 검사만) |
| 이메일 발송 | [src/lib/email.ts](src/lib/email.ts) — nodemailer SMTP + `inquiryEmailHtml` / `orderConfirmationEmailHtml` |
| Rate Limit 단일 출처 ⭐신규 | [src/lib/contact-rate-limit.ts](src/lib/contact-rate-limit.ts) — `isRateLimited()`를 `api/contact`에서 이 파일로 이동(로직 변화 없음), `/api/quote`와 IP별 분당 카운터를 공유(같은 IP 합산 분당 3회) |

> **기관 견적 요청(Quote)** — 비회원 문의와 보안 패턴(BotID·rate limit·honeypot)은 같지만 저장소(`quote_requests`)와 후속 절차(관리자 PDF 발급)가 별개다. 아래는 견적 전용 파일.

| 역할 | 파일 |
|---|---|
| API ⭐신규 | [src/app/api/quote/route.ts](src/app/api/quote/route.ts) — BotID + Rate Limit(`contact-rate-limit` 공유) + Honeypot + 이메일/사업자번호 형식 검증 + PC 수 최소 10대(`QUOTE_MIN_PC`) 검증 → `quote_requests` INSERT → `notifyAdmin`(after) |
| 폼 ⭐신규 | [src/app/public-sector/QuoteForm.tsx](src/app/public-sector/QuoteForm.tsx) — `/public-sector`(기관 도입 페이지)에 배치, 클라이언트 선검증 후 `/api/quote` 호출 |
| 최소 PC 대수 상수 ⭐신규 | [src/lib/quote-constants.ts](src/lib/quote-constants.ts) — `QUOTE_MIN_PC = 10`, 폼·API·060 마이그레이션 CHECK 제약이 같은 값을 참조 |
| 관리자 처리 | §2.3 관리자 표의 "견적 요청 목록·PDF 발급" 행 참조(같은 파일을 두 번 적지 않음) |

### 2.8 봇 차단 (Vercel BotID)

| 역할 | 파일 |
|---|---|
| Next.js 설정 | [next.config.ts](next.config.ts) — `withBotId(nextConfig)` |
| 클라이언트 초기화 | [src/instrumentation-client.ts](src/instrumentation-client.ts) — `/api/contact`, `/api/quote`(⭐신규), `/api/auth/check-email` 등 보호 등록 |
| 서버 검증 | 각 API 라우트에서 `checkBotId()` 호출 → `isBot: true` 시 차단 |

---

## 3. 데이터 흐름

### 3.1 결제 → 라이선스 발급

```
[사용자: Pricing 페이지에서 "Get started"]
   ↓ buildCheckoutUrl(rawUrl, userId, utm)
   → checkout[custom][user_id], checkout[custom][utm_*] 주입
   ↓
Lemon Squeezy 체크아웃 (오버레이 또는 리다이렉트)
   ↓ 결제 완료
LS Webhook → /api/webhooks/lemonsqueezy
   ↓ verifyLSWebhook(rawBody, signature)  [HMAC-SHA256]
   ↓ event_name: 'order_created'
[1] orders 테이블 INSERT (lemon_squeezy_order_id, user_id, product_id, total)
[2] licenses 테이블 INSERT
     ├─ GeniePost 일반: generateSerialKey()로 자체 키 생성
     └─ GeniePost Pro / 신규: fetchLsLicenseKey(orderId)로 LS API 조회
[3] sheets.appendLicenseRow({email, serialKey, expiresAt, isPro, status: '활성'})
     → CoreZent 라이선스 시트에 새 행 추가 (A~G)
[4] sendEmail(orderConfirmationEmailHtml)
     → 사용자에게 시리얼 키 + 다운로드 링크 발송
[5] notifyNewOrder({...})  ⭐신규(문서 반영)
     → 관리자에게 새 주문 알림 메일(front_settings.notify_new_order가 'false'가 아니면)
```

> 계좌이체(무통장 입금) 주문은 `api/orders/bank-transfer/route.ts`가 `pending_deposit`으로 만든다. 관리자가 `/admin/orders`에서 [입금 확인]을 누르면 `api/admin/orders/confirm-deposit` → `lib/bank-transfer-license.ts`가 **지니워크만** 자동 발급한다(2026-12-07~): 조건부 UPDATE(pending_deposit→paid, 한 요청만 이김) → 키 `GW-XXXX-XXXX-XXXX` 수량만큼 → 본체 `licenses`(실패 시 입금 대기로 되돌림) → 지니워크 DB `license_keys`(source=`bank_transfer`, 월간 +1개월·연간 +1년) → 고객 안내 메일(`lib/license-mail.ts`, 가이드 PDF 첨부). 앱 DB 등록이 실패하면 고객 메일을 보류(인증 안 되는 키 안내 방지)하고 경고+관리자 알림, 주문 상세 [라이선스 메일 다시 보내기]로 마저 처리(키가 0개인 결제 완료 주문은 같은 자리 [라이선스 발급하고 메일 보내기]). 옵션·상품 조회 실패나 등급 없는(none) 옵션은 상태를 바꾸기 전에 멈추거나 상태만 바꾼다. 만료일은 한국 달력 기준. **다른 제품은 예전처럼 상태만** 바꾸고 라이선스는 직접 보낸다.

### 3.2 데스크톱 앱 → 라이선스 검증 (GeniePost / Google Sheets 경로)

> GenieStock·GenieWork는 동일한 요청/응답 shape를 쓰되 `_lib_supabase.ts`로 별도 Supabase(`license_keys`/`hwid_mapping`)에서 검증한다 (티어별 다중 PC 허용).

```
[GeniePost 데스크톱 앱 실행]
   ↓
POST /api/license/validate { key, hwid }
   ↓
findByKey(key)  →  Google Sheets B열 검색 (A:G 전체 read)
   ↓
isStopped(F열)  →  STOPPED  → { valid: false, errorCode: 'STOPPED' }
isExpired(F열, D열)  →  EXPIRED → { valid: false, errorCode: 'EXPIRED' }
   ↓
HWID(C열) 비어있음  →  patchCell(rowNum, 'C', hwid) + patchCell(rowNum, 'F', 'active')
                       (병렬 Promise.all)
HWID 일치  →  정상 통과
HWID 불일치  →  HWID_MISMATCH (다른 PC에서 이미 인증됨)
   ↓
{ valid: true, tier, expiresAt, remainingDays: calcRemainingDays(D열) }
```

### 3.3 구독 만료일 갱신 (LS 자동 결제)

```
LS: subscription_updated webhook
   ↓
[DB] subscriptions UPDATE: status, current_period_end
   ↓
[DB] licenses UPDATE: expires_at = current_period_end (license.subscription_id JOIN)
   ↓
sheets.updateLicenseExpiry({ serialKey, expiresAt })
   → 시트 D열 새 만료일로 업데이트 (F열 수식 자동 재계산)
```

### 3.4 회원가입 → 탈퇴 재가입 차단

```
[사용자: 회원가입 폼 제출]
   ↓ RegisterForm 제출 전
POST /api/auth/check-email { email }
   ↓ checkBotId() (BotID 검증)
   ↓ rpc('get_user_id_by_email')  →  auth.users 조회
   ↓
profiles.status === 'inactive' (탈퇴한 계정)
   →  status: 'inactive' 반환  →  UI 차단 ("재가입할 수 없습니다")
profiles.status === 'active'
   →  status: 'active'  →  중복 가입 차단 ("이미 가입된 이메일입니다")
profiles 없음
   →  status: 'not_found'  →  Supabase Auth signUp 진행
```

### 3.5 비회원 문의

```
[사용자: /contact 폼 제출]
   ↓ FormData (email, subject, message, attachment, website[honeypot])
POST /api/contact
   ↓ checkBotId()
   ↓ Rate Limit (IP별 1분 3회 — Supabase RPC `check_contact_rate_limit`, /api/quote와 카운터 공유)
   ↓ Honeypot 체크 (website 필드 채워지면 200 success 가짜 반환)
   ↓ 이메일 형식·길이 검증, 5MB 첨부 검증
   ↓ DB INSERT inquiries (이메일 실패해도 OK)
   ↓ sendEmail(ADMIN_EMAIL, replyTo: 사용자, attachments?)
   ↓ 200 { success: true }
```

### 3.6 기관 견적 요청 → 관리자 PDF 발급 ⭐신규

```
[담당자: /public-sector 페이지 QuoteForm 제출]
   ↓ { org, email, bizno?, dept?, person?, phone?, seats(≥10), needed?, payment?, note?, website[honeypot] }
POST /api/quote
   ↓ checkBotId() → Honeypot → 이메일 형식·사업자번호 형식 검증 → PC 수 ≥ QUOTE_MIN_PC(10)
   ↓ Rate Limit (contact-rate-limit 공유 카운터, IP별 1분 3회)
   ↓ DB INSERT quote_requests (status='received')
   ↓ after(): notifyAdmin({kind:'new_ticket', ...})  → 관리자에게 접수 알림
   ↓ 200 { ok: true }

[관리자: /admin/quotes 목록에서 행 확장 → IssueQuoteForm]
   ↓ 상품 옵션(product_prices) + 수량 선택 → "견적서 만들기"
POST /api/admin/quotes/issue { requestId, productPriceId, quantity }
   ↓ requireAdmin()
   ↓ 공급자 정보 7항목(front_settings company_*) 검증 → 하나라도 비면 차단
   ↓ 도장·폰트 파일 존재 확인(fs.existsSync) → 없으면 차단
   ↓ 금액 계산: 합계 = 단가(product_prices.price, VAT포함) × 수량 (사이트 표시가 그대로 보존)
             부가세 = 합계 × 10/110 반올림, 공급가액 = 합계 − 부가세 (역산 표기만)
   ↓ DB INSERT quote_issues (quote_no는 시퀀스+UNIQUE 자동 채번, 발급 스냅샷 저장)
   ↓ buildQuotationPdf() — @react-pdf/renderer, 나눔고딕 임베드 + 도장 PNG 합성
   ↓ (PDF 생성 실패 시 방금 만든 quote_issues 행을 DELETE로 되돌림 — 번호 결번은 무해)
   ↓ DB UPDATE quote_requests SET status='quoted', quoted_at, quoted_by
   ↓ 200 PDF 바이너리 (Content-Disposition: attachment) → 브라우저가 즉시 다운로드
```

> ⚠️ 견적 요청·발급 어느 단계에서도 `orders`·`licenses`에는 어떤 행도 만들지 않는다 — 견적은 주문이 아니다.

### 3.7 결제수단 변경 (셀프서비스) ⭐신규

```
[사용자: /dashboard/billing에서 "결제수단 변경" 클릭]
   ↓ PaymentMethodButton
POST /api/subscriptions/portal { subscriptionId }
   ↓ 로그인 확인 → RLS 클라이언트로 본인 구독 조회 + user_id 이중 확인
   ↓ lemon_squeezy_subscription_id 없음 → { code: 'NO_LS_SUBSCRIPTION' } (테스트/수동 데이터라 관리 화면 실체 없음)
   ↓ LS API GET /v1/subscriptions/{id} (cache: 'no-store' — 캐시 금지)
   ↓ attributes.urls.update_payment_method 추출 (customer_portal 미사용)
   ↓ 200 { ok: true, url }
   → window.location.href = url (같은 탭 이동, 주소는 24시간만 유효·저장 안 함·매번 재발급)
```

### 3.8 이메일 변경 (계정 셀프서비스) ⭐신규

```
[사용자: /dashboard/settings EmailChangeSection에서 새 이메일 입력·제출]
   ↓
supabase.auth.updateUser({ email }, { emailRedirectTo: `${SITE_URL}/auth/callback?redirect=/dashboard/settings` })
   ↓ Supabase Auth가 새 주소로 확인 메일 발송 (Secure email change 켜져 있으면 기존 주소로도 발송)
   ↓ 사용자가 메일의 확인 링크 클릭 (요청한 브라우저에서 열어야 함)
GET /auth/callback?type=email_change&...
   ↓ verifyOtp() 처리 (기존 로직 그대로, type 유니언만 확장) → auth.users.email 실제 반영
   ↓ redirect → /dashboard/settings
```

> ⚠️ 결제사(Lemon Squeezy)에 등록된 결제 알림 수신 주소는 이 흐름으로 바뀌지 않는다 — 결제사 쪽 주소는 §3.7의 결제수단 변경 화면에서 별도로 관리.

### 3.9 고객지원 문의 제출 + 첨부 ⭐신규

```
[사용자: /dashboard/support TicketForm 제출]
   ↓ FormData(subject, category, priority, message, attachment?)
submitTicket(formData) [서버 액션]
   ↓ 로그인 확인
   ↓ (첨부 있으면) 5MB 검사 + 확장자 정규화·허용목록(ALLOWED_ATTACHMENT_EXTENSIONS) 검증
   ↓ storage.support-attachments 업로드 (경로: {user_id}/{uuid}.{ext}, 원본 파일명은 경로에 넣지 않음)
   ↓ 업로드 실패 → 여기서 중단(아직 아무 행도 안 생김, 재시도 안전)
   ↓ support_tickets INSERT (category 포함 시도 → 42703(칸 없음=062 미적용)이면 category 없이 폴백 재시도)
   ↓ support_replies INSERT (본문 + 첨부 메타 3칸)
   ↓ 실패 시 보상 삭제: 방금 만든 ticket DELETE(소유자 조건 이중 확인) + 업로드 파일 제거
   ↓ after(): notifyNewTicket({...}) → 관리자 알림 (같은 계정 30분 내 반복 제출은 억제)
   ↓ { ok: true } → 폼 초기화 + 성공 토스트 (실패는 { ok: false, reason } → 입력 보존, 화면에 사유 표시)
```

---

## 4. 데이터베이스 (Supabase PostgreSQL)

마이그레이션: [supabase/migrations/](supabase/migrations/) — 001~066 (65개, 039 결번). ⚠️ 아래 4.1~4.5 표는 견적서 라운드(060·061)·문의 첨부/유형 라운드(062)·법령 감시 라운드(066)와 과거 주요 변경만 반영한 요약이며, 028~059 구간의 모든 마이그레이션이 개별 서술되어 있지는 않음 — 정확한 컬럼은 항상 해당 `.sql` 파일을 1차 출처로 확인할 것.

**부동산 계산기·법령 감시 테이블** (055 생성, 065·066 보강 — 전부 운영 적용 완료)

| 테이블 | 역할 | 비고 |
|---|---|---|
| `tax_rules` | 세율·공제·기준액 등 계산 근거 전량. 시행 기간·status(confirmed/proposed/repealed)별 이력 구조 | 056 기간 중복 방지 EXCLUDE, 057 공통 세목(`common`)+법령 참조(`law_id`·`law_article_no`), 058 세목 확장 |
| `tax_regulated_areas` | 조정대상지역 지정/해제 이력 | 059 `note`, 065 `is_partial`(시·군·구 일부만 지정) |
| `tax_law_change_queue` | 법령 개정 감지 큐 | 066 `matched_rule_keys`(조 단위라 한 건에 여러 룰) + (법령ID,조번호,시행일) COALESCE UNIQUE 인덱스 + 조회 인덱스 |
| `tax_law_watch_state` ⭐신규 | 감시 배치 실행 상태(단일 행 `id=1`) — 마지막 처리 날짜·실행 시각·성공 여부·오류 | 066. 실패한 날짜는 처리 완료로 올리지 않는다 |
| `tax_test_cases` · `tax_calculation_logs` | 회귀 검증용 케이스 · 계산 이력 | 055 |

> RLS: `tax_rules`·`tax_regulated_areas`만 공개 SELECT(계산기가 anon으로 읽음). 나머지 넷은 **정책 0개 = service_role 전용**.

### 4.1 사용자 데이터

| 테이블 | 주요 컬럼 | 출처 마이그레이션 |
|---|---|---|
| `profiles` | id (auth.users FK), email, full_name, avatar_url, role(user/admin), status(active/inactive), created_at | 001, 023, 052(country 제거) |
| `user_status` 흐름 | 탈퇴 시 status='inactive' → check-email API에서 재가입 차단 | 023 |

### 4.2 상품·가격

| 테이블 | 주요 컬럼 | 출처 |
|---|---|---|
| `products` | id, name, slug, tagline, description, category, logo_url, manual_url, is_active, order_index, tags, pricing_features, product_features (JSON), license_duration_days, **badge_text**, **badge_color** | 002, 013, 015, 017, 027 |
| `product_prices` | id, product_id, type(subscription/one_time), interval(monthly/annual), price, lemon_squeezy_variant_id, checkout_url, is_active | 002, 026 |
| `changelogs` | id, product_id, version, release_date, is_latest, download_urls(JSON), content(JSON: new_features/improvements/bug_fixes/breaking_changes) | 006 |

### 4.3 주문·라이선스·구독

| 테이블 | 주요 컬럼 | 출처 |
|---|---|---|
| `orders` | id, user_id, product_id, lemon_squeezy_order_id, total, status, created_at, **org_name**, **org_biz_reg_no**, **org_contact_name**, **tax_invoice_no**(전부 nullable — ⭐신규 기관 구매 정보, 관리자 주문 상세에서만 입력) | 003, 061 |
| `licenses` | id, user_id, order_id, product_id, serial_key UNIQUE, status(active/expired/revoked), max_devices, expires_at, download_url, lemon_squeezy_license_key | 003 |
| `license_activations` | id, license_id, device_fingerprint, device_name, activated_at, last_seen_at, UNIQUE(license_id, device_fingerprint) | 003 |
| `subscriptions` | id, user_id, license_id, lemon_squeezy_subscription_id, status, billing_interval, current_period_end, cancellation_reason | 003, 012, 024 |

### 4.4 프론트엔드 콘텐츠 (CMS)

| 테이블 | 용도 |
|---|---|
| `front_sections` | 랜딩 섹션 visibility/순서 (hero/product/how_it_works/features/pricing/testimonials/faq/cta) |
| `front_content` | key-value 일반 텍스트 (hero_headline1, cta_btn1_text 등) |
| `guide_docs` | 웹 사용 설명서(/guide) 원고 — 한 판이 한 줄(manuscript=원고 .md 전체, images=그림 이름→보관함 경로·크기·지문, version=기준 판). 최근 줄이 사이트에 나오고 예전 줄은 되살리기용으로 남김. service role 전용(076). 해석은 `lib/guide-manuscript.ts`(서버·브라우저 공용), 읽기·정제는 `lib/guide-doc.ts` |
| `trial_applications` | 무료 체험 관문 신청 기록(077) : 회원 한 사람에 한 줄(이메일 확인·설문 답·키 발급 시각. `phone_verified_at`은 2026-12-23부터 쓰지 않음. `optional_agreed_at`(078)이 비면 선택 동의를 하지 않은 것이고 선택 문항 칸도 빈다). 읽기는 본인과 관리자(RLS), 쓰기는 서버만. 신청 1년 뒤 예약 작업 `purge-trial-applications`가 삭제, 탈퇴 때 즉시 삭제. 켜고 끄기는 `front_settings.trial_gate`(off/on/회원 번호, 처음 값 off). 확인 함수는 `lib/trial-gate.ts`의 `checkTrialGate`, 설문 규칙은 `lib/trial-survey.ts`, 관리자 화면은 `/admin/trial-applications`. 하루 발급 상한은 `front_settings.trial_daily_cap`(없으면 30) |
| `trial_source_counts` | 체험 신청서 「지니워크를 어디서 보셨나요?」의 곳별 누적 숫자(080). 보기 8개의 이름(`source`)과 숫자(`total`)뿐이다. ★ 누가 무엇을 골랐는지 남기지 않는다 : 회원 번호·이메일·접속 주소·날짜를 더하지 말 것. 서버(서비스 롤)만 읽고 쓴다. 신청서 저장과 숫자 올리기는 함수 `submit_trial_survey`가 한 번에 하고, 처음 낼 때만 센다. 보기 이름은 `lib/trial-survey.ts`의 `SEEN_SOURCES`와 같아야 한다. 관리자 화면은 합계가 10(`SOURCE_MIN_TOTAL`)이 되기 전에는 곳별 숫자를 브라우저로 보내지 않는다 |
| `front_features` | 기능 카드 그리드 |
| `front_steps` | How It Works 단계 |
| `front_interviews` | Testimonials |
| `front_faqs` | FAQ 아코디언 |
| `announcement_banner` | 상단 공지 배너 |
| `about_page` | About 페이지 블록 |
| `front_settings` | key-value 시스템/운영 설정(site_name·support_email·footer_info·SMTP·계좌이체 등, 최초 005/007). ⭐신규 키(문서 반영): `company_name`/`company_biz_no`/`company_ceo`/`company_address`/`company_biz_type`/`company_biz_item`/`company_phone`(견적서 공급자 정보 7종, 하나라도 비면 견적서 발급 차단) · `notify_new_order`/`notify_new_ticket`(관리자 알림 켬/끔, 미설정 시 기본 켜짐). key-value 구조라 새 키 추가에 스키마 마이그레이션 불필요 |

마이그레이션(위 8개 CMS 테이블 한정): 007, 009, 013, 015, 016, 019, 025

### 4.5 지원·기타

| 테이블 | 용도 |
|---|---|
| `support_tickets` | 사용자 문의 티켓 + 답변 스레드, **category**(⭐신규 문의 유형 6종 CHECK, nullable) (004, 020, 062) |
| `support_replies`(첨부 칸 추가) ⭐신규 | 답글에 **attachment_path**/**attachment_name**/**attachment_size**(전부 nullable) 추가 — 파일 실체는 비공개 storage 버킷 `support-attachments`(public=false, 5MB 제한)에만 저장, `storage.objects`에 정책 추가 없음(=service_role 서버 전용 업로드·서명 URL 발급) (062, 대표님 적용 대기) |
| `inquiries` | 비회원 문의 (`/api/contact`에서 INSERT, 022) |
| `downloads` | 라이선스 다운로드 추적 (021) |
| `affiliate_*` | 제휴 프로그램 (005) |
| `quote_requests` ⭐신규 | 기관 견적 요청 1건=1행 — org_name, biz_reg_no, department, contact_name, phone, email, pc_count(CHECK ≥10), needed_by, payment_pref, note, status(received/quoted), quoted_at, quoted_by, ip_address. RLS 켜고 정책 없음(서버 전용, 060) |
| `quote_issues` ⭐신규 | 견적서 발급 이력 1회=1행 — request_id FK, **quote_no**(시퀀스+UNIQUE 자동 채번 `CZQ-연도-0001`), product_price_id, quantity, unit_price, total_amount(발급 당시 스냅샷), issued_by, issued_at. RLS 켜고 정책 없음(서버 전용, 060) |

---

## 5. 외부 API 사용 현황

### 5.1 Supabase

| 영역 | 환경변수 | 클라이언트 |
|---|---|---|
| 브라우저 (RLS 적용) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | [client.ts](src/lib/supabase/client.ts) |
| 서버 컴포넌트 (쿠키) | 동일 | [server.ts](src/lib/supabase/server.ts) |
| **어드민 (RLS 우회)** | `SUPABASE_SERVICE_ROLE_KEY` | [admin.ts](src/lib/supabase/admin.ts) — 웹훅·관리자 라우트 전용 |

> Storage 버킷 ⭐신규: `support-attachments`(비공개, public=false, 5MB) — 062 마이그레이션이 생성. 새 env 변수는 없음(admin 클라이언트가 그대로 사용). 업로드는 `dashboard/support/page.tsx`의 서버 액션, 서명 URL 발급은 `admin/support/[id]/page.tsx`가 담당 — 둘 다 service_role 경유(브라우저 직접 접근 불가).

### 5.2 Lemon Squeezy

| 환경변수 | 용도 |
|---|---|
| `LEMONSQUEEZY_API_KEY` | 라이선스 키 조회, 구독 취소, deactivate |
| `LEMONSQUEEZY_WEBHOOK_SECRET` | 웹훅 HMAC-SHA256 서명 검증 |
| `LEMONSQUEEZY_STORE_ID` | 스토어 ID (라이선스 키 검증 필터링) |

API 베이스: `https://api.lemonsqueezy.com/v1/`
헤더: `Authorization: Bearer {API_KEY}`, `Accept: application/vnd.api+json`, `Content-Type: application/vnd.api+json`

### 5.3 라이선스 저장소 env (Google Sheets + 라이선스 전용 Supabase)

**Google Sheets (서비스 계정 JWT)**

| 환경변수 | 용도 |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | 두 시트 공통 |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | `\n` 이스케이프 → 실제 줄바꿈 변환 후 사용 |
| `GOOGLE_SHEETS_SPREADSHEET_ID` + `GOOGLE_SHEETS_TAB_NAME` | **CoreZent 동기화 시트** ([sheets.ts](src/lib/sheets.ts)) — LS 웹훅 동기화 |
| `GOOGLE_SHEET_ID` + `GOOGLE_SHEET_TAB` | **GeniePost 라이선스 검증 시트** ([_lib.ts](src/app/api/license/_lib.ts)) — 앱이 호출 |

**라이선스 전용 Supabase (server 전용·RLS 우회, 본체 DB와 별개 프로젝트)**

| 환경변수 | 용도 |
|---|---|
| `LICENSE_SUPABASE_URL` + `LICENSE_SUPABASE_SERVICE_ROLE_KEY` | **GenieStock 라이선스** ([_lib_supabase.ts](src/app/api/license/_lib_supabase.ts)) — `license_keys`/`hwid_mapping` |
| `GW_SUPABASE_URL` + `GW_SUPABASE_SERVICE_ROLE_KEY` | **GenieWork 라이선스** — GenieStock과도 물리적으로 분리된 별도 프로젝트 |

**GenieWork 테스터 AI 프록시 — Edge Function secret** (Next.js `.env` 아님, `supabase secrets set`으로 GW 프로젝트에만 주입)

| 환경변수 | 용도 |
|---|---|
| `ANTHROPIC_API_KEY` | 진짜 AI 제공사 키 — 서버(Edge Function) 전용. 클라/응답/로그 미노출 |
| `ANTHROPIC_BASE_URL`·`ANTHROPIC_VERSION` (선택) | 제공사 엔드포인트·API 버전 |
| `TESTER_MAX_TOKENS`·`TESTER_MAX_TOKENS_CAP` (선택) | 콜당 출력 토큰 기본/상한(과지출 방지) |
| `TESTER_USE_COUNT_TOKENS`·`TESTER_CHARS_PER_TOKEN` (선택) | 입력 토큰 정확 측정(count_tokens) on/off·폴백 추정 계수 |

> ⚠️ 본체 / GenieStock / GenieWork 3개 Supabase + 2개 Google Sheets가 모두 다른 env를 쓴다 — 혼동이 가장 흔한 버그. `GOOGLE_SHEET_ID`·`GOOGLE_SHEET_TAB`는 `.env.example`에 누락되어 있으니 `.env.local`에 직접 추가.

### 5.4 Vercel BotID

| 위치 | 보호 대상 |
|---|---|
| [next.config.ts](next.config.ts) | `withBotId` 래퍼 |
| [instrumentation-client.ts](src/instrumentation-client.ts) | 클라이언트 토큰 자동 첨부 — `/api/contact` POST, `/api/quote` POST(⭐신규), `/api/auth/check-email` POST 등 |
| 각 라우트 | `checkBotId()` 서버 검증 |

> 보호하지 **않는** 엔드포인트:
> - `/api/webhooks/lemonsqueezy` (LS 서버는 정당한 봇, HMAC 검증으로 충분)
> - `/api/license/*` (데스크톱 앱이 호출, BotID 토큰 발급 불가)
> - `/api/admin/*` (admin 미들웨어 보호)
> - `/dashboard/*` (Supabase Auth 보호)

### 5.5 이메일 (Nodemailer SMTP)

[src/lib/email.ts](src/lib/email.ts) — `sendEmail({to, subject, html, replyTo, attachments})` + HTML 템플릿:
- [src/lib/admin-notify.ts](src/lib/admin-notify.ts) ⭐신규(문서 반영) — 새 SMTP 설정 없이 위 `sendEmail`을 재사용. 새 주문(카드·계좌이체)·새 티켓·새 견적 요청 알림의 단일 창구. 수신 주소는 `front_settings.support_email`, 켬/끔은 `notify_new_order`/`notify_new_ticket`, 새 env 변수는 없음
- `inquiryEmailHtml` — 비회원 문의 알림 (관리자에게)
- `orderConfirmationEmailHtml` — 주문 확인 (구매자에게)

### 5.6 분석

| 도구 | 위치 |
|---|---|
| Vercel Analytics | [layout.tsx](src/app/layout.tsx) `<VercelAnalytics />` |
| Vercel Speed Insights | [layout.tsx](src/app/layout.tsx) `<SpeedInsights />` |
| GA / Meta Pixel / PostHog (옵션) | [src/components/Analytics.tsx](src/components/Analytics.tsx) |

### 5.7 검색엔진 색인 제출 (IndexNow · Google Indexing API) ⭐신규

[src/lib/seo/indexing.ts](src/lib/seo/indexing.ts) — 서버 전용. `submitToIndexNow`(Bing·Naver·Yandex 등, 구글 미지원) + `submitToGoogleIndexing`(Google Indexing API v3 `urlNotifications:publish`, 서비스 계정 JWT) + `submitUrlsToSearchEngines`(둘 동시 제출). 표준 URL은 [src/lib/site.ts](src/lib/site.ts)의 `SITE_URL`을 공통 사용. 관리자 콘솔의 [ReindexPanel](src/app/admin/settings/ReindexPanel.tsx) → [/api/admin/seo/reindex](src/app/api/admin/seo/reindex/route.ts)에서 호출.

| 환경변수 | 용도 |
|---|---|
| `INDEXNOW_KEY` (선택) | IndexNow 키. 미설정 시 코드 기본 공개 키(`5ae2e03853bc47f8a8569d00d31788d4`) 사용 — `public/{키}.txt` 파일명과 반드시 일치해야 소유 증명됨 |
| `GOOGLE_INDEXING_CREDENTIALS` (선택) | Google Indexing API 서비스 계정 키 JSON 전체(1순위) |
| `GOOGLE_INDEXING_CLIENT_EMAIL` / `GOOGLE_INDEXING_PRIVATE_KEY` (선택) | 색인 전용 서비스 계정 개별 지정(2순위) |
| (미설정 시 자동 재사용) | 위 셋 다 없으면 `GOOGLE_SERVICE_ACCOUNT_EMAIL`/`GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`(시트용)를 재사용(3순위) |
| `NEXT_PUBLIC_SITE_URL` → `NEXT_PUBLIC_APP_URL` (폴백) | `getSiteUrl()`이 읽는 표준 URL 소스. apex(`corezent.com`)로 설정돼도 `www.corezent.com`으로 정규화 |

> 위 4개 env는 모두 `.env.example`에 이미 반영됨(누락 없음). 어느 서비스 계정을 쓰든 **Search Console 자산에 '소유자'로 등록**돼 있어야 Google Indexing API 호출이 승인됨.

### 5.8 법제처 국가법령정보 OPEN API (법령 개정 자동 감시) ⭐신규

계산기 룰의 근거 조문이 개정되면 감지해 관리자 큐에 쌓는다. **룰은 자동으로 고치지 않는다** — 무엇을 어떻게 고칠지는 사람이 원문을 대조해 판단하고 룰 편집 화면에서 넣는다.

| 파일 | 역할 |
|---|---|
| [law-api.ts](src/lib/tax/law-api.ts) | API 호출 (fetch·타임아웃·오류) |
| [law-api-parse.ts](src/lib/tax/law-api-parse.ts) | 응답 파싱·정규화·안전장치(`requireTotalCnt`·`digitsOnly`·`normalizeLawId`) |
| [law-api-error.ts](src/lib/tax/law-api-error.ts) | `LawApiError` (순환 참조 회피용 별도 파일) |
| [law-watch.ts](src/lib/tax/law-watch.ts) | 배치 실행 흐름·상태 저장 |
| [law-watch-scan.ts](src/lib/tax/law-watch-scan.ts) | 하루치 처리(대조·큐 저장) |
| [law-watch-targets.ts](src/lib/tax/law-watch-targets.ts) | 감시 대상 조회·(법령ID, 조번호) 실재 검증 |
| [api/cron/tax-law-watch/route.ts](src/app/api/cron/tax-law-watch/route.ts) | Cron 진입점 (`maxDuration = 60`) |
| [admin/tax/law-changes/](src/app/admin/tax/law-changes/) | 관리자 화면 (목록·상태 카드·처리 상태 변경) |

**쓰는 API 3종** (베이스 `https://www.law.go.kr/DRF/`)

| target | 엔드포인트 | 용도 |
|---|---|---|
| `lsHstInf` | `lawSearch.do` | `regDt`(YYYYMMDD)로 그날 바뀐 법령 목록 |
| `lsJoHstInf` | `lawService.do` | `ID`(법령ID) + `JO`(6자리 조번호)로 조문 변경 이력. 감시 대상 실재 검증에도 사용 |
| `oldAndNew` | — | 신구법 대조. **호출하지 않고** 관리자 화면이 국가법령정보센터 공개 URL로 링크만 건다(인증키 노출 회피) |

> ⚠️ 응답 판정의 핵심: 정상 응답은 결과가 0건이어도 `totalCnt`를 반드시 싣는다. 법제처는 인증 실패·점검 중에도 **HTTP 200 + JSON**으로 안내 문구를 돌려주므로, `totalCnt` 유무로 '진짜 0건'과 '조회 실패'를 가른다. 이 검사가 없으면 조회 실패를 "그날 개정 없음"으로 읽고 날짜를 처리 완료로 올려 **그날 개정을 영영 놓친다**.

| 환경변수 | 용도 |
|---|---|
| `LAW_API_OC` | 법제처 OPEN API 인증값(OC). open.law.go.kr 발급. 서버 전용 — `NEXT_PUBLIC_` 금지 |
| `CRON_SECRET` | Vercel Cron이 붙이는 `Authorization: Bearer <값>` 검증. **미설정이면 라우트가 모든 요청을 거부**. ⚠️ HTTP 헤더에 실리므로 **영문·숫자·기호만** — 한글이 들어가면 배포 자체가 거부됨 |

### 5.9 Vercel Cron ⭐신규 (프로젝트 최초 도입)

[vercel.json](vercel.json)이 유일한 cron 선언이다(이 파일도 이번에 처음 생성).

```json
{ "crons": [{ "path": "/api/cron/tax-law-watch", "schedule": "0 20 * * *" }] }
```

`schedule`은 **UTC 기준**이라 한국시간 05:00이다. JSON에는 주석을 달 수 없어 시간대 설명은 라우트 파일 상단에 적어 두었다. 배치는 '어제'까지만 처리하므로 한국에서 막 끝난 하루를 본다 — 오늘을 처리 완료로 올리면 그날 늦게 공포되는 개정을 다시 볼 기회가 없기 때문이다.

---

## 6. 미들웨어·자동화

| 시점 | 동작 | 위치 |
|---|---|---|
| 모든 요청마다 | Supabase 세션 자동 리프레시 + 로그인 여부 — `getClaims()`(로그인 표 ES256 서명을 공개 키로 직접 확인, 2026-12-09 `getUser()`에서 교체해 요청마다 0.11초 절약). 다른 기기 로그아웃은 표 만료(최대 1시간)까지 여기서 모르므로, 화면·서버 동작은 각자 `getUser()`로 다시 확인한다 | [middleware.ts](src/middleware.ts) |
| `/dashboard`, `/admin` 접근 | 비로그인 시 `/auth/login?redirect=...` + `return_to` 쿠키 | middleware |
| `/auth/login`, `/auth/register` 접근 | 이미 로그인된 사용자는 `/dashboard`로 | middleware |
| `/admin/*` 진입 | `profiles.role='admin'` 검증 (RLS 재귀 회피 위해 admin client 사용) — 틀과 **화면마다** 각각 | [admin/layout.tsx](src/app/admin/layout.tsx) + 각 page.tsx의 `requireAdminPage()` |
| 쿠키 초기 동의 | `CookieConsentBanner` 표시 → 동의 시 GA/Pixel 활성화 | [CookieConsentBanner.tsx](src/components/CookieConsentBanner.tsx) |
| 문의·견적 요청마다(정정 — in-memory Map 아님) | IP별 분당 3회 제한을 Supabase RPC(`check_contact_rate_limit`)로 원자적 카운트(다중 서버리스 인스턴스에도 안전, 별도 cleanup 불필요) | [lib/contact-rate-limit.ts](src/lib/contact-rate-limit.ts) — `/api/contact`·`/api/quote` 공유 |
| 새 주문·새 견적 요청·새 문의 티켓 응답 후 | `after()`로 관리자 알림 메일 비동기 발송(본 처리 지연·실패 없음) | webhooks/lemonsqueezy, orders/bank-transfer, `api/quote`, `dashboard/support/page.tsx`(`submitTicket`) → [lib/admin-notify.ts](src/lib/admin-notify.ts) |
| 회원 목록 CSV 내보내기 시 ⭐신규 | 반출 기록(`admin_activity_log` INSERT)이 먼저 성공해야만 CSV를 생성 — 기록이 실패하면 반출 자체를 거부(누가 언제 무엇을 내보냈는지 없이는 개인정보 파일이 안 나감) | [admin/users/actions.ts](src/app/admin/users/actions.ts) `exportUsersCsv()` |
| 매일 한국시간 05:00 ⭐신규 | **Vercel Cron** — 법제처에서 그날 바뀐 법령을 받아 감시 대상 조문이 실제로 바뀌었는지 확인하고 큐에 넣는다. 실패한 날짜는 처리 완료로 올리지 않아 다음 실행이 다시 시도한다 | [vercel.json](vercel.json) → [api/cron/tax-law-watch](src/app/api/cron/tax-law-watch/route.ts) → [law-watch.ts](src/lib/tax/law-watch.ts) |

---

## 7. 빌드·실행

```bash
npm run dev    # Turbopack dev server (port 3003)
npm run build  # Next.js production build
npm run start  # production server
npm run lint   # ESLint
```

**배포**: Vercel 자동 배포 (`git push origin main` → 즉시 빌드/배포). [CLAUDE.md](CLAUDE.md) 작업 규칙 14번 참고: 커밋 후 반드시 push.

**유의사항**:
- `.next` 캐시 손상 시 `rm -rf .next && npm run build`
- TypeScript: 동일 파일 내 `import dynamic from 'next/dynamic'`과 `export const dynamic`은 충돌 — `import lazy from 'next/dynamic'`로 alias
- `src/app/page.tsx`는 `force-dynamic` (DB 데이터 SSR)
- ⭐신규 견적서 PDF 자산(`src/assets/quotation/`)은 [next.config.ts](next.config.ts)의 `outputFileTracingIncludes['/api/admin/quotes/issue']`로 서버리스 번들에 명시 포함 — 이 설정이 빠지면 로컬에서는 되는데 Vercel 배포본에서만 폰트·도장 파일을 못 찾는 사고가 남
- ⭐신규 서버 액션 첨부 업로드 한도: [next.config.ts](next.config.ts)의 `experimental.serverActions.bodySizeLimit`을 `'6mb'`로 설정(문의 티켓 첨부 5MB + 여유분) — 이 값보다 큰 요청은 서버 액션 자체가 거부됨(개별 코드의 5MB 검사와는 별개 계층)

---

## 8. 알려진 제약·주의사항

| 항목 | 제약 | 대응 |
|---|---|---|
| 라이선스 저장소 분산 (Sheets×2 + Supabase×3) | 제품별로 저장소·env가 분리됨 (이력 상의 이유) | 향후 통합 검토 |
| `license_activations.last_seen_at` | 컬럼은 있으나 업데이트하는 API 없음 | 앱이 validate 호출 시 last_seen 갱신 로직 추가 필요 (TODO) |
| Google Sheets API | 분당 60회 read, 100회 write 한도 | LS 웹훅 단발 호출이므로 현재 안전, 단 batch revoke 시 주의 |
| LS 웹훅 멱등성 | 같은 이벤트 재전송 가능 | `lemon_squeezy_order_id` UNIQUE로 중복 INSERT 방지 |
| Rate Limit (Contact·Quote) — 정정 | 과거 in-memory Map 방식이었으나 현재는 Supabase RPC(`check_contact_rate_limit`, 050) 기반 → 다중 인스턴스에서도 정확 | `/api/contact`·`/api/quote`가 [lib/contact-rate-limit.ts](src/lib/contact-rate-limit.ts) 공유(같은 IP 합산 분당 3회). RPC 자체가 실패하면 fail-open(정상 사용자 통과) |
| 견적서 발급 = 견적일 뿐 세금계산서 아님 ⭐신규 | `/api/admin/quotes/issue`는 PDF 견적서만 만든다. 실제 세금계산서는 홈택스에서 대표님이 직접 발급 | 발급 후 번호를 `orders.tax_invoice_no`에 수기 기록(자동 발급 연동 아님) |
| 견적서 공급자 정보 미입력 시 발급 전면 차단 ⭐신규 | `front_settings`의 `company_*` 7종 중 하나라도 비면 `/api/admin/quotes/issue`가 400으로 거부(빈칸 견적서 방지) | 관리자 → 설정 → 견적서 공급자 정보에서 7종 모두 입력 필요 |
| `quote_requests`/`quote_issues` RLS ⭐신규 | RLS는 켜져 있으나 정책이 하나도 없음 = 브라우저(익명·로그인 불문) 접근 전면 차단, 오직 service role(서버)만 접근 | `/api/quote`·`/api/admin/quotes/issue`·`/admin/quotes` 모두 `createAdminClient()` 사용, 새 화면 추가 시에도 반드시 서버 경유 |
| BotID 토큰 | 클라이언트만 발급 가능 (네이티브 앱 X) | 앱 호출 라우트(`/api/license/*`)는 BotID 미적용 |
| 디자인 시스템 이원화 (GenieWork 재브랜딩) | 퍼블릭(페이퍼: `--color-paper`/`--color-ink` 등)과 `dashboard`·`admin`(다크: `--color-bg`/`--color-surface` 등)이 서로 다른 토큰·컴포넌트를 사용 | 새 컴포넌트 작성 시 대상 영역(퍼블릭 vs 대시보드/관리자) 확인 후 `src/components/ui/`(페이퍼 전용) 또는 기존 다크 스타일 중 맞는 쪽 사용. 양쪽에서 쓰이는 컴포넌트는 `.theme-paper` 조상 셀렉터로 분기 |
| Google Indexing API 일일 할당량 | 기본 200건/일, 공식 지원 범위는 채용·라이브 구조화 데이터가 우선(그 외 URL은 승인이 보수적일 수 있음) | 대량 URL은 IndexNow(Bing·Naver 등, 별도 제한 없음)가 더 안정적 — 두 채널 모두 시도하되 부분 실패 허용 |
| Google 서비스 계정 JSON 커밋 방지 | 리포지토리 루트에 다운로드한 `.json` 키 파일을 실수로 두는 사례 발생 | `.gitignore`에 `corezent-saas-*.json`·`*-service-account*.json`·`gcp-*.json` 패턴 추가 — 신규 서비스 계정 키 파일명도 이 패턴을 따를 것 |
| 결제수단 변경 서명 주소 재사용 금지 ⭐신규 | LS가 내려주는 `update_payment_method` 주소는 24시간만 유효 | DB에 저장하지 않고 클릭마다 재발급(`cache: 'no-store'`) — 캐시·재사용 절대 금지 |
| 062(문의 첨부·유형) 미적용 상태에서도 문의는 정상 동작 ⭐신규 | `support_tickets.category`·`support_replies.attachment_*` 칸과 `support-attachments` 버킷이 아직 없으면, 유형은 저장을 생략(42703 감지 후 폴백)하고 첨부는 업로드 단계에서 실패 안내만 표시 — 문의 접수 자체는 막히지 않음 | 대표님이 062를 Supabase SQL Editor에서 적용해야 유형·첨부 기능이 완전히 켜짐(비멱등 — 재실행 금지) |
| 로그인 고객 문의 첨부 확장자 제한 vs 비회원 문의 무제한 ⭐신규 | 대시보드 `TicketForm`은 허용 목록(`ALLOWED_ATTACHMENT_EXTENSIONS` — 이미지·PDF·문서·압축 등)만 허용하지만, 비회원 `ContactForm`은 기존 동작 그대로 확장자 제한이 없음(동작 무변화 원칙으로 손대지 않음) | 두 폼이 같은 `AttachmentField` UI를 쓰지만 서버 쪽 검증 강도가 다르다는 점을 새 코드 작성 시 유의 |

---

## 9. 변경 이력

| 날짜 | 작업 | 변경 규모 |
|---|---|---|
| 2026-07-02 | 퍼블릭 페이지 GenieWork 재브랜딩(페이퍼 테마) — 공통 UI 프리미티브(`ui/`) 6종, 히어로 보조 컴포넌트 2종 신규, `globals.css` 페이퍼 토큰·애니메이션 추가, `layout.tsx` Noto Serif KR 도입, 퍼블릭 전 페이지 `theme-paper` 적용(dashboard·admin은 다크 유지), `products.ts` 페이퍼 뱃지 상수, `CountrySelect` 이중 테마 지원, Navbar fixed→sticky | 신규 8 · 수정 다수(프레젠테이션 레이어, 로직/DB/API 변경 없음) |
| 2026-07-07 | SEO 색인 자동화 — 표준 URL 단일 출처(`lib/site.ts`) 신규 도입해 `robots.ts`·`sitemap.ts`가 공통 사용(Host를 항상 www.corezent.com으로 정규화), IndexNow+Google Indexing API 제출 헬퍼(`lib/seo/indexing.ts`) 및 관리자 전용 재색인 API(`/api/admin/seo/reindex`)·설정 페이지 버튼(`ReindexPanel`) 추가, IndexNow 키 소유 증명 파일 배포, Google 서비스 계정 JSON `.gitignore` 패턴 추가 | 신규 5 · 수정 3(+.gitignore) |
| 2026-07-23 | 국가(country) 필드 전면 제거 — 회원가입 국가 선택·저장 흐름, dashboard 설정·admin(사용자 목록/상세·주문 상세) 국가 표시 삭제, `profiles.country` 컬럼 DROP(052), 죽은 코드 `CountrySelect`·`lib/countries.ts` 삭제 | 삭제 2 · 수정 7 · 마이그레이션 1(052) |
| 2026-08-13 | 기관 견적서 발급 시스템 — 견적 요청 접수(`/api/quote` + `/public-sector` QuoteForm, BotID·rate limit 공유·honeypot)와 관리자 목록·PDF 발급(`/admin/quotes` + IssueQuoteForm, `@react-pdf/renderer`로 나눔고딕·도장 합성) 신규, `quote_requests`/`quote_issues`(060, RLS 켜고 정책 없음=서버 전용) 및 `orders` 기관 정보 4컬럼(061) 마이그레이션 추가, 주문 상세 `OrgInfoSection`(기관명·사업자번호·담당자·세금계산서번호), 문의·견적 공용 rate limit을 `lib/contact-rate-limit.ts`로 분리(로직 변화 없음, 카운터 공유), `front_settings`에 `company_*` 7종(견적서 공급자 정보)·`notify_new_order`/`notify_new_ticket`(알림 스위치) 키 추가. 겸사 문서 반영: 이전 라운드에 배포된 관리자 알림 단일 창구(`lib/admin-notify.ts`)·랜딩 문구 예비값 단일 출처(`lib/front-defaults.ts`)를 최초로 §2·§6에 기재, §2.4의 삭제된 `LicenseCopyButton` 참조를 실제 공용 `CopyButton`으로 정정, 문의 Rate Limit 설명을 실제 구현(Supabase RPC)에 맞게 정정 | 신규 16 · 수정 6(+문서 정정 3곳) · 마이그레이션 2(060·061) |
| 2026-08-14 | 계정 셀프서비스 — 결제수단 변경 전용 화면 서명 주소 발급(`/api/subscriptions/portal`, 24시간 유효라 매번 재발급, `update_payment_method`만 열어 요금제 변경 미동기화 위험 차단) + 이메일 변경(`EmailChangeSection`, Supabase Auth `updateUser` 확인 메일 방식). `BillingTable`은 `lsSubscriptionId` 있으면 상태 무관 버튼 노출, `auth/callback`은 `type` 유니언에 `email_change` 추가, `lib/auth-error.ts`에 `isEmailInUse()` 추가 | 신규 4 · 수정 4 |
| 2026-08-14 | 문의 첨부 공용화·사용자 목록 CSV·문의 유형 — 비회원 문의 첨부 UI를 공용 부품(`AttachmentField`+중립 모듈 `lib/attachment.ts`)로 추출해 대시보드 `TicketForm`(문의 유형·첨부 포함, 서버 액션 결과값으로 실패 표시)과 공유, 관리자 사용자 목록을 서버 페이지네이션(`query.ts` 단일 출처)으로 전환하고 CSV 내보내기(`CsvExportButton`, `admin_activity_log` 반출 기록 선행) 추가, 관리자 문의 목록·상세에 유형 표시·첨부 서명 URL 제공, `support_tickets.category`(6종 CHECK)·`support_replies` 첨부 3칸 + 비공개 storage 버킷 `support-attachments`(062, 대표님 적용 대기) 추가, `next.config.ts`에 `serverActions.bodySizeLimit '6mb'` 설정 | 신규 7 · 수정 7 · 마이그레이션 1(062, 적용 대기) |
| 2026-12-07 | 계좌이체 지니워크 라이선스 자동 발급 + 0.19.3 반영 | `lib/bank-transfer-license.ts`·`lib/license-mail.ts`·`src/assets/guides/` 신규, confirm-deposit 라우트·주문 목록/상세(다시 보내기 버튼)·`insertLicense` source 타입 확장. DB: 상품 설명·홈 문구 기능 37→38가지·검사(4)·계약서 검토, 변경 이력 v0.17.0~v0.19.3(설치 링크), /manual 0.19.3판. 같은 날 판 정렬 보조키(version) |
| 2026-12-16 | 사용 설명서 /guide로 통일·관리자 편집 | 예전 /docs·관리자 쪽 편집기·`/api/search`·manual_pages(075 DROP) 삭제, /docs→/guide 넘김. /guide 원고를 DB(`guide_docs`·guide 보관함, 076)로 옮기고 관리자 「사용 설명서」(`admin/content/guide`)에서 원고 올리기·내려받기(`/api/admin/guide/manuscript`)·장·절 고치기. `scripts/build-guide.mjs`·`guide-data.json`·`public/guide/` 삭제. 메뉴·꼬리 「사용 설명서」·메뉴 「부동산 계산기」는 로그인 뒤에만(`components/LoginOnly`) |
| 2026-12-23 | 무료 체험 관문 Wave 2(꺼진 상태) | `/trial`에 이메일 확인(`/trial/confirm`)과 설문, 관리자 「체험 신청」 추가. `trial_applications`(077). 휴대폰 인증(Wave 3) 전에는 켜면 아무도 새 키를 받지 못함 |
| 2026-12-23 | 무료 체험 관문 Wave 4(꺼진 상태) | 휴대폰 인증(Wave 3)은 하지 않기로 함 : 조건은 이메일 확인·신청서·체험 받은 적 없음. 네이버 가입자는 확인 메일을 거침. 하루 상한 20→30, 관리자 설정 `trial_daily_cap`, 닿으면 하루 한 번 알림. `findTrialFor`는 회원 번호로 만든 키를 메일이 달라도 돌려줌 |
| 2026-12-23 | 체험 신청서 동의 나누기·방침 개정 준비 | 부서명·주로 만드는 문서·희망 PC 대수를 선택 문항으로. 동의를 필수와 선택으로 나누고, 선택 동의가 없으면 선택 문항의 답을 저장하지 않음(`lib/trial-survey.ts`, `trial_applications.optional_agreed_at` 078). 개인정보처리방침 본문을 `legal/privacy/PrivacyDoc.tsx`로 옮기고 개정본을 넣어 둠. 공지일은 `lib/privacy-revision.ts`의 `PRIVACY_NOTICE_ON`(지금 null = 공지 전, 관리자만 `/legal/privacy/revised` 미리보기). 시행일(30일 뒤)에 저절로 바뀜 |
| 2026-12-23 | 체험 키 이메일 1년 뒤 지우기·상한 세는 대상 | 라이선스 DB `license_keys.trial_issuer`(011) : 비어 있음 = 사이트 발급 아님(유료·기관·관리자·예전 키), `site`, `gate`. 하루 상한은 이 칸이 채워진 키만 센다. `purge_gate_trial_emails()`가 매일 04:50(KST) `gate` 키의 `buyer_email`을 발급 1년 뒤 비운다. ★ 예전 키에 이 칸을 채우지 말 것 |
| 2026-12-23 | 개인정보처리방침 개정 공지·체험 키 이메일 삭제 대상 넓힘 | `PRIVACY_NOTICE_ON` = 2026-12-23, 시행 2027-01-22. 예전 Google 신청서는 2027-06-30까지 보관한 뒤 파기. `purge_gate_trial_emails()`(012)가 관문 이전의 체험 키(source `tester`)까지 발급 1년 뒤 이메일을 비운다. 관리자가 기간을 늘린 키는 늘린 기간이 끝난 날부터 1년. 방침 2장과 함께 고칠 것 |
| 2026-12-23 | 네이버 자동 연결 막음 | 네이버 브리지(`api/auth/naver/userinfo`)가 본체 DB 함수 `naver_link_state`(079, 읽기 전용, 서버만)로 확인한 뒤, 기존 회원과 이메일이 같으면 연결하지 않고 로그인 화면에서 안내한다. 이미 연결된 회원과 새 가입은 그대로. 규칙은 `lib/naver-link.ts`, 안내는 `lib/auth-callback-error.ts`(`email_taken`). ★ Supabase 네이버 설정의 「이메일 없이도 허용」을 켜지 말 것. 079를 지우면 네이버 로그인이 모두 멈춘다 |
| 2026-12-23 | 체험 키 이메일 기준 하나로 | 라이선스 DB 013 : 관문 전 키와 관문 키 모두 발급 1년, 기간을 늘린 키는 늘린 기간이 끝난 날부터 1년, 기한을 없앤 키는 중지한 날(`license_keys.stopped_at`, 매일 04:50 작업이 적음)부터 1년. PC 수와 결제 주기는 기준과 무관. 글은 `lib/trial.ts`의 `TRIAL_EMAIL_KEEP` 하나를 방침 2장과 신청서 동의가 함께 쓴다 |
| 2026-12-23 | 작업 기록의 체험 키 이메일 가리기 | `admin_activity_log`에 새로 쌓이는 기록에서 무료 체험 키(013과 같은 기준, `keyRules.isTrialMailKey`)의 이메일만 `ab***@korea.kr`로 적는다(`mask.maskEmail`). 키 수정 기록과 키 목록·회원 CSV 기록의 검색어(`keyQuery.maskTrialSearch`, 확인 실패면 가림). 유료·기관·tester-admin과 이미 쌓인 기록은 그대로 |
| 2026-12-29 | 지니워크 0.19.8 반영·저장 공간 2GB | DB만 바꿈 : `changelogs` v0.19.8(최신, /download·/trial·메일의 설치 파일 출처), `guide_docs` 새 판(여섯 자리, 그림 06-30 둘째 장 1280×630), `front_settings.manual_file_url`, `products.system_requirements`(지니워크 500MB → 2GB 이상). 코드는 `ProductForm.tsx` 입력 예시 한 줄 |
| 2026-12-29 | 옛 구글 신청서 링크 없앰 | 블로그 54편의 「지니워크 무료 체험 신청」과 `lib/trial.ts`의 `TRIAL_APPLY_URL_DEFAULT`(설정 행이 없을 때만 씀)를 /trial로. 신구조문대비표 글 문장 고침 |
| 2026-12-29 | 사용 설명서 6-5-3 한 줄·PDF 교체 | DB만 바꿈 : `guide_docs` 새 판(기준 판 0.19.8 그대로), `front_settings.manual_file_url`(옛 PDF는 보관함에 남김) |
| 2027-01-02 | 지니워크 0.19.9·0.19.10 반영 | DB만 바꿈 : `changelogs` v0.19.9·v0.19.10(최신, /download·/trial·메일의 설치 파일 출처), `guide_docs` 새 판(네 자리), `front_settings.manual_file_url`. 판 차례는 날짜가 먼저라 0.19.10이 위(같은 날 두 판만 판 이름 글자 차례) |
| 2027-01-02 | 판 차례를 숫자로 견줌 | `lib/changelog-order.ts`의 `byNewestRelease`(날짜 먼저, 같은 날이면 판 번호 숫자) 하나를 /changelog·/rss.xml·관리자 상품 수정이 함께 씀. 검사 `scripts/check-changelog-order.mjs` |
| 2027-01-02 | 체험 신청서에 「어디서 보셨나요?」 | 필수 문항 하나(처음 낼 때만 보임). 답은 `trial_source_counts`(080)의 숫자만 1 올리고 신청 기록·로그·메일·CSV에 남기지 않음. 신청서 저장이 upsert에서 함수 `submit_trial_survey`로 바뀜. 관리자 「체험 신청」에 곳별 숫자와 합계. 관문은 꺼진 상태 그대로 |
| 2027-01-02 | 사이트 글 : 업무시간 중심, 기능 36가지 | 기능 개수를 모든 곳에서 36가지로(지니 학습·자료 요약실은 세지 않음). AI 비용의 「35가지 평균 약 96원」은 그대로. DB : `front_content` 첫 화면 머리글, `front_steps`(일반 문구 두 단계 공개 끔 → 4단계), `front_settings.seo_meta_description`, `front_about_stats`, `front_faqs` 2, `products` geniework 설명. 코드 : `/trial`의 `Rules()` 안내 세 줄과 제목 아래 글, `SectionHeader`의 `sub`가 글 대신 화면 조각도 받음, 첫 화면 설명 글의 줄바꿈 살림(`whitespace-pre-line`). 블로그 58편. 되돌리기 db-backup/2027-01-02_업무시간과36가지_되돌리기.sql |
| 2027-01-02 | 이용약관 개정 예고(시행 2027-02-10)·크레딧 안내 | 약관 본문을 `legal/terms/TermsDoc.tsx`로 옮기고 공지일·시행일을 `lib/terms-revision.ts`에 둠(방침 개정과 같은 방식). 시행 전 : `/legal/terms` 맨 위 예고 + `/legal/terms/revised`. 시행일 0시(한국)부터 저절로 새 약관, 지금 약관은 `/legal/terms/2026-12-16`. 바뀌는 글은 제5조 1항과 부칙뿐. ⚠️ 그날 요금 화면과 결제 금액도 함께 바뀌어야 한다(아직 안 함). 검사 `scripts/check-terms-revision.mjs`. 기관 도입·보안 화면에 크레딧 견적 한 문장 |

---

*최초 작성: 2026-04-29 | 프로젝트: CoreZent SaaS*
