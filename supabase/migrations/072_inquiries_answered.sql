-- ============================================================
-- 072_inquiries_answered.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 비회원 문의에 「답변함」 표시 (수정계획 5-6, 대표님 승인 2026-12-14)
--   답장은 메일로 보내고(사이트는 보냈는지 알 수 없음) 관리자가 [답변함으로 표시]를 누르면 적힌다.
--   answered_at  : 답변함으로 표시한 시각 (비어 있으면 답변 안 함)
--   answered_by  : 표시한 관리자 (비어 있는데 answered_at이 있으면 = 이 기능 전에 들어온 문의)
--   기존 문의(적용 시점까지)는 대표님 결정대로 「답변함 · 적용 전 문의」로 넣고 시작한다.
--   쓰기는 관리자 화면 서버 기능(service role)만 — 정책은 022의 admin_full_access 그대로.
--   되돌리기: ALTER TABLE public.inquiries DROP COLUMN answered_by, DROP COLUMN answered_at;
-- ============================================================

ALTER TABLE public.inquiries
  ADD COLUMN IF NOT EXISTS answered_at timestamptz,
  ADD COLUMN IF NOT EXISTS answered_by uuid;  -- 외래 키 없음: 관리자 계정을 지워도 「적용 전 문의」로 잘못 보이지 않게

-- 「답변 안 함」 모아 보기·개요 숫자용
CREATE INDEX IF NOT EXISTS inquiries_unanswered_idx
  ON public.inquiries (created_at DESC) WHERE answered_at IS NULL;

-- 이 기능 전에 들어온 문의 = 답변함(적용 전 문의)
UPDATE public.inquiries SET answered_at = now() WHERE answered_at IS NULL;
