-- ============================================================
-- 071_front_org_cases.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 기관 도입 화면(/public-sector) 「실제 도입 사례」 (대표님 승인 2026-12-14)
--   관리자 「도입 기관·사례」 화면에서 넣고, 보임(is_visible) 사례만 공개 화면에 나온다.
--   쓰기는 관리자 화면의 서버 기능(service role)만 — 그래서 쓰기 정책은 두지 않는다.
--   되돌리기: DROP TABLE public.front_org_cases;
-- ============================================================

CREATE TABLE public.front_org_cases (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  org_name    text        NOT NULL,   -- 기관 이름(공개 허락받은 표기 그대로)
  title       text        NOT NULL,   -- 업무 (예: 예산 편성 산출내역서)
  body        text        NOT NULL,   -- 어떻게 썼나 (2~3줄)
  result      text,                   -- 달라진 점 (선택, 한 줄 — 기관이 확인해 준 내용만)
  is_visible  boolean     NOT NULL DEFAULT true,
  order_index integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.front_org_cases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "보임 사례만 공개 조회" ON public.front_org_cases
  FOR SELECT USING (is_visible = true);
