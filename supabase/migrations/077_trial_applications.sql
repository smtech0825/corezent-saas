-- ============================================================
-- 077_trial_applications.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 무료 체험 관문(이메일 확인 → 설문 → 휴대폰 인증)의 신청 기록과 켜고 끄는 설정.
--   1) trial_applications : 회원 한 사람에 한 줄. 쓰기는 서버(서비스 롤)만, 읽기는 본인과 관리자만.
--   2) front_settings.trial_gate : 'off'(처음 값) / 'on' / 회원 번호(그 회원에게만 켜서 시험)
--   3) 신청한 날부터 1년이 지난 기록을 매일 지운다(한국시간 04:40)
-- 되돌리기: db-backup/2026-12-23_체험관문077_되돌리기.sql
-- ============================================================

CREATE TABLE public.trial_applications (
  user_id           uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  -- 이메일 확인(가입 이메일이 확인되지 않은 회원만 쓴다). 확인 번호는 해시만 저장한다
  pending_email     text,
  email_token_hash  text,
  email_sent_at     timestamptz,
  email_sent_count  integer NOT NULL DEFAULT 0,
  verified_email    text,
  email_verified_at timestamptz,
  -- 설문
  submitted_at      timestamptz,
  org_name          text,
  org_type          text,
  org_type_other    text,
  department        text,
  applicant_name    text,
  email             text,
  doc_types         text[],
  doc_other         text,
  hardest_task      text,
  pc_count          text,
  pc_env            text,
  feedback_agreed   boolean,
  privacy_agreed_at timestamptz,
  -- 휴대폰 인증을 마친 시각(Wave 3에서 채운다). 번호나 대조값은 이 표에 두지 않는다
  phone_verified_at timestamptz,
  key_issued_at     timestamptz
);

CREATE INDEX idx_trial_applications_submitted ON public.trial_applications (submitted_at DESC);

ALTER TABLE public.trial_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trial_applications FROM anon, authenticated;
GRANT SELECT ON public.trial_applications TO authenticated;
CREATE POLICY "본인과 관리자만 체험 신청 조회" ON public.trial_applications
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id OR public.is_admin());

INSERT INTO public.front_settings (key, value, category)
VALUES ('trial_gate', '"off"', 'general') ON CONFLICT (key) DO NOTHING;

SELECT cron.schedule('purge-trial-applications', '40 19 * * *',
  $$DELETE FROM public.trial_applications WHERE COALESCE(submitted_at, created_at) < now() - interval '1 year'$$);
