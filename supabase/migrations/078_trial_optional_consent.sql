-- ============================================================
-- 078_trial_optional_consent.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 체험 신청서의 선택 동의(제품 개선과 사용 안내)를 한 시각. 비어 있으면 동의하지 않은 것이고,
--       그때는 부서명 · 주로 만드는 문서 · 오래 걸리는 업무 · 희망 PC 대수를 저장하지 않는다.
-- 되돌리기: db-backup/2026-12-23_체험선택동의078_되돌리기.sql
-- ============================================================
ALTER TABLE public.trial_applications ADD COLUMN optional_agreed_at timestamptz;
