-- ============================================================
-- 011_geniework_trial_issuer.sql
-- 대상 DB: 지니워크 라이선스 전용 Supabase (GW_SUPABASE_*)
-- 설명: 체험 키가 어디서 나갔는지 적는 칸과, 관문으로 받은 체험 키의 이메일을 발급 1년 뒤 지우는 예약 작업(대표님 결정 2026-12-23).
--   trial_issuer : NULL = 사이트가 발급한 체험 키가 아님(유료 · 기관 · 관리자가 만든 키 · 이 칸이 생기기 전의 키 전부)
--                  'site' = 관문이 꺼진 때 사이트가 발급 / 'gate' = 관문(이메일 확인과 신청서)을 거쳐 발급
--   하루 상한은 이 칸이 채워진 키만 센다. 이메일은 'gate'인 키만 지운다(012에서 관문 이전의 체험 키까지 넓혔다).
--   ★ 예전 키에 이 칸을 채워 넣지 말 것. 하루 상한을 잘못 세게 된다. 이메일을 지우는 기준은 013부터 이 칸과 무관하다.
-- 되돌리기: db-backup/2026-12-23_체험키이메일011_되돌리기.sql
-- ============================================================

ALTER TABLE public.license_keys
  ADD COLUMN trial_issuer text CHECK (trial_issuer IN ('site', 'gate'));

CREATE FUNCTION public.purge_gate_trial_emails() RETURNS integer
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  -- 'gate' 하나로도 충분하지만, 잘못 채워진 키가 있어도 유료·기관 키는 건드리지 않게 겹쳐 막는다
  UPDATE public.license_keys k SET buyer_email = NULL
   WHERE k.trial_issuer = 'gate' AND k.source = 'tester' AND k.license_key LIKE 'test-%'
     AND k.ls_order_id IS NULL AND k.buyer_email IS NOT NULL
     -- 관리자가 유료처럼 바꿔 준 키(결제 주기 · PC 수 · 만료일을 고친 키)는 남긴다
     AND k.plan IS NULL AND k.tier = '1pc' AND k.expires_at < now()
     AND k.issued_at < now() - interval '1 year'
     AND NOT EXISTS (SELECT 1 FROM public.gw_org_licenses o WHERE o.license_key = k.license_key);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.purge_gate_trial_emails() FROM PUBLIC, anon, authenticated;

-- 매일 한국시간 04:50
SELECT cron.schedule('purge-gate-trial-emails', '50 19 * * *', 'SELECT public.purge_gate_trial_emails()');
