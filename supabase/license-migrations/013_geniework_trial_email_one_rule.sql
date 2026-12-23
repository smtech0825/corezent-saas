-- ============================================================
-- 013_geniework_trial_email_one_rule.sql
-- 대상 DB: 지니워크 라이선스 전용 Supabase (GW_SUPABASE_*)
-- 설명: 체험 키의 이메일을 지우는 기준을 관문 전 키와 관문으로 받은 키 모두 하나로 맞춘다(대표님 결정 2026-12-23).
--   기본                 : 발급한 날부터 1년
--   기간을 늘린 키       : 늘린 기간이 끝난 날부터 1년. 처음 준 기간보다 길면 늘린 키로 본다
--                          (시범 운영 키는 30일, 사이트가 발급한 키는 14일. 그날 밤까지라 15일 미만)
--   기한을 없앤 키       : 이용이 끝난 날(관리자가 키를 중지한 날)부터 1년. 중지하지 않은 키는 이용 중으로 보고 남긴다
--   PC 수(tier)와 결제 주기(plan)를 바꾼 것은 기준에 영향을 주지 않는다.
--   건드리지 않는 키     : 구매한 유료 키(출처가 다르거나 주문 번호가 있음) · 기관 키 · 관리자가 만든 키(tester-admin · manual)
--   stopped_at           : 기한을 없앤 체험 키가 중지된 날. 매일 04:50 작업이 적는다(다시 쓰게 하거나 기한을 넣으면 비운다).
--                          다른 키에는 쓰지 않는다. 결제 쪽 코드가 고치는 줄에 트리거를 걸지 않으려고 이렇게 했다.
--   방침 2장과 신청서 동의 문구(lib/trial.ts의 TRIAL_EMAIL_KEEP)와 같아야 한다. 예약 작업은 011의 것을 그대로 쓴다.
-- 되돌리기: db-backup/2026-12-23_체험키이메일013_되돌리기.sql
-- ============================================================

ALTER TABLE public.license_keys ADD COLUMN stopped_at timestamptz;

CREATE OR REPLACE FUNCTION public.purge_gate_trial_emails() RETURNS integer
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  UPDATE public.license_keys k
     SET stopped_at = CASE WHEN k.expires_at IS NULL AND NOT k.is_active THEN now() END
   WHERE k.source = 'tester' AND k.license_key LIKE 'test-%'
     AND (k.expires_at IS NULL AND NOT k.is_active) <> (k.stopped_at IS NOT NULL);

  UPDATE public.license_keys k SET buyer_email = NULL
   WHERE k.source = 'tester' AND k.license_key LIKE 'test-%'
     AND k.ls_order_id IS NULL AND k.buyer_email IS NOT NULL
     AND CASE
       WHEN k.expires_at IS NULL THEN k.stopped_at
       WHEN k.expires_at > k.issued_at + CASE WHEN k.issued_at < timestamptz '2026-12-01 00:00+09'
                                              THEN interval '30 days' ELSE interval '15 days' END
         THEN k.expires_at
       ELSE k.issued_at
     END < now() - interval '1 year'
     AND NOT EXISTS (SELECT 1 FROM public.gw_org_licenses o WHERE o.license_key = k.license_key);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.purge_gate_trial_emails() FROM PUBLIC, anon, authenticated;
