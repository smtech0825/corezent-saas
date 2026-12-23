-- ============================================================
-- 012_geniework_trial_email_all.sql
-- 대상 DB: 지니워크 라이선스 전용 Supabase (GW_SUPABASE_*)
-- 설명: 이메일을 1년 뒤 지우는 대상을 관문 이전의 체험 키(사이트가 발급한 키와 시범 운영 키)까지 넓힌다(대표님 결정 2026-12-23).
--   관문으로 받은 키('gate')는 011과 같다: 발급한 날부터 1년.
--   그 밖의 체험 키(source 'tester')도 발급한 날부터 1년. 다만 관리자가 기간을 늘려 준 키는 늘린 기간이 끝난 날부터 1년.
--     늘렸는지는 처음 준 기간과 견줘 안다: 시범 운영 키(2026년 11월까지 발급)는 30일, 사이트가 발급한 키는 14일(그날 밤까지라 15일 미만).
--   유료 · 기관 · 관리자가 만든 키(tester-admin · manual) · 만료일이 없는 키 · 결제 주기를 넣어 준 키는 건드리지 않는다.
--   방침 2장(PrivacyDoc.tsx)과 같아야 한다. 매일 04:50에 도는 예약 작업은 011의 것을 그대로 쓴다(함수 이름이 같다).
-- 되돌리기: db-backup/2026-12-23_체험키이메일012_되돌리기.sql
-- ============================================================

CREATE OR REPLACE FUNCTION public.purge_gate_trial_emails() RETURNS integer
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  UPDATE public.license_keys k SET buyer_email = NULL
   WHERE k.source = 'tester' AND k.license_key LIKE 'test-%'
     AND k.ls_order_id IS NULL AND k.plan IS NULL AND k.buyer_email IS NOT NULL
     AND k.expires_at < now()
     AND CASE
       WHEN k.trial_issuer = 'gate' THEN k.tier = '1pc' AND k.issued_at < now() - interval '1 year'
       WHEN k.expires_at > k.issued_at + CASE WHEN k.issued_at < timestamptz '2026-12-01 00:00+09'
                                              THEN interval '30 days' ELSE interval '15 days' END
         THEN k.expires_at < now() - interval '1 year'
       ELSE k.issued_at < now() - interval '1 year'
     END
     AND NOT EXISTS (SELECT 1 FROM public.gw_org_licenses o WHERE o.license_key = k.license_key);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.purge_gate_trial_emails() FROM PUBLIC, anon, authenticated;
