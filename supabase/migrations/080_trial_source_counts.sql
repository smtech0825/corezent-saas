-- ============================================================
-- 080_trial_source_counts.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 체험 신청서 「지니워크를 어디서 보셨나요?」의 곳별 누적 숫자.
--   ★ 누가 무엇을 골랐는지 남기지 않는다(대표님 결정 2027-01-02). 이 표에 회원 번호, 이메일, 접속 주소, 날짜와 시각을 더하지 말 것.
--   1) trial_source_counts : 보기 8개의 이름과 숫자만. 서버(서비스 롤)만 읽고 쓴다.
--   2) submit_trial_survey : 신청서 저장과 숫자 올리기를 한 번에 한다(함께 되거나 함께 안 된다).
-- 되돌리기: db-backup/2027-01-02_체험유입경로080_되돌리기.sql
-- ============================================================

CREATE TABLE public.trial_source_counts (
  source text    PRIMARY KEY,
  total  integer NOT NULL DEFAULT 0
);

-- 보기는 src/lib/trial-survey.ts의 SEEN_SOURCES와 같아야 한다(scripts/check-trial-survey.mjs가 대조한다)
INSERT INTO public.trial_source_counts (source) VALUES
  ('유튜브'), ('인스타그램'), ('네이버 검색'), ('블로그'), ('기사'), ('카페'), ('동료 추천'), ('기타');

ALTER TABLE public.trial_source_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trial_source_counts FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.trial_source_counts TO service_role;

CREATE FUNCTION public.submit_trial_survey(p_user_id uuid, p_answers jsonb, p_source text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  a public.trial_applications := jsonb_populate_record(NULL::public.trial_applications, p_answers);
  v_first boolean;
BEGIN
  -- 같은 회원이 동시에 내면 뒤의 요청은 여기서 기다렸다가 「이미 냄」으로 처리된다
  INSERT INTO public.trial_applications (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT submitted_at IS NULL INTO v_first FROM public.trial_applications WHERE user_id = p_user_id FOR UPDATE;
  -- 그 사이 탈퇴 등으로 줄이 지워졌으면 저장하지 않고 실패로 알린다
  IF NOT FOUND THEN
    RAISE EXCEPTION 'trial_row_missing';
  END IF;

  -- 처음 낸 시각(submitted_at)은 고쳐 내도 그대로 둔다(보유 기간 1년의 기준)
  UPDATE public.trial_applications SET
    email = a.email, org_name = a.org_name, org_type = a.org_type, org_type_other = a.org_type_other,
    department = a.department, applicant_name = a.applicant_name, doc_types = a.doc_types, doc_other = a.doc_other,
    hardest_task = a.hardest_task, pc_count = a.pc_count, pc_env = a.pc_env, feedback_agreed = a.feedback_agreed,
    privacy_agreed_at = a.privacy_agreed_at, optional_agreed_at = a.optional_agreed_at,
    submitted_at = COALESCE(submitted_at, now()), updated_at = now()
  WHERE user_id = p_user_id;

  IF v_first THEN
    LOCK TABLE public.trial_source_counts IN SHARE ROW EXCLUSIVE MODE;
    -- 고르지 않았거나 모르는 값이면 위의 저장까지 모두 되돌린다. 오류 글에 고른 답을 적지 않는다
    IF NOT EXISTS (SELECT 1 FROM public.trial_source_counts WHERE source = p_source) THEN
      RAISE EXCEPTION 'trial_source_missing';
    END IF;
    -- ★ 고른 줄만 고치면 그 줄과 신청 기록에 같은 거래 번호(xmin)가 남아 누가 골랐는지 이어진다.
    --   그래서 8줄을 늘 함께 고친다. WHERE는 조건 없는 UPDATE를 막는 설정(safeupdate) 때문에 적는다
    UPDATE public.trial_source_counts SET total = total + (source = p_source)::int WHERE total >= 0;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_trial_survey(uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_trial_survey(uuid, jsonb, text) TO service_role;
