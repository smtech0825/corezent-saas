-- ============================================================
-- 070_privacy_retention.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 개인정보 처리 정비(대표님 승인 2026-12-09 — 법률문서_수정안 5장)
--   1) 마케팅 수신 동의 기본값 true → false (광고성 정보는 본인이 직접 동의해야 함 — 정보통신망법)
--      ⚠️ 이미 가입한 회원의 값은 바꾸지 않는다(실제 데이터 변경은 대표님 별도 승인 사항).
--   2) 가입 처리 함수(handle_new_user)가 가입 폼의 마케팅 선택(메타데이터 marketing_opt_in)을 반영.
--      ★ 운영 DB의 실제 함수(001과 다름 — name·avatar_url 채움)를 기준으로 그 칸만 추가했다.
--   3) 보유 기간이 지난 기록 정리 함수 + pg_cron 매일 실행(한국시간 04:30)
--      - 접속 IP·브라우저 정보: 3개월 지나면 비움(로그인 세션·문의·견적·PC 변경 기록·추천 클릭)
--      - 비회원 문의·견적 요청: 3년 지나면 삭제(전자상거래법 소비자 불만·분쟁 처리 기록 3년)
--      - 문의 속도 제한 IP: 1일(기존 050과 같음 — 문의가 없는 날에도 지워지게)
-- ============================================================

-- 1) 마케팅 기본값
ALTER TABLE public.profiles ALTER COLUMN marketing_opt_in SET DEFAULT false;

-- 2) 가입 처리 함수 — 마케팅 선택 반영('true' 문자열일 때만 동의, 그 외·소셜 가입은 false)
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO public.profiles (id, name, avatar_url, marketing_opt_in)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data->>'name',
      NEW.raw_user_meta_data->>'full_name',
      split_part(COALESCE(NEW.email, ''), '@', 1),
      'User'
    ),
    NEW.raw_user_meta_data->>'avatar_url',
    COALESCE(NEW.raw_user_meta_data->>'marketing_opt_in', '') = 'true'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$;

-- 3) 보유 기간 정리 함수 — 지운 건수를 돌려준다(수동 실행 시 확인용)
CREATE OR REPLACE FUNCTION public.purge_expired_personal_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sessions int; v_inq_ip int; v_quote_ip int; v_reset_ip int; v_clicks int;
  v_inq_del int; v_quote_del int; v_rate int;
BEGIN
  -- 로그인 기록: 3개월 넘게 쓰지 않은 세션의 IP·브라우저 정보만 비운다(세션은 살려 둬 로그아웃시키지 않음)
  UPDATE auth.sessions SET ip = NULL, user_agent = NULL
   WHERE (ip IS NOT NULL OR user_agent IS NOT NULL)
     AND GREATEST(created_at, updated_at, refreshed_at AT TIME ZONE 'UTC') < now() - interval '3 months';
  GET DIAGNOSTICS v_sessions = ROW_COUNT;

  UPDATE inquiries SET ip_address = NULL
   WHERE ip_address IS NOT NULL AND created_at < now() - interval '3 months';
  GET DIAGNOSTICS v_inq_ip = ROW_COUNT;

  UPDATE quote_requests SET ip_address = NULL
   WHERE ip_address IS NOT NULL AND created_at < now() - interval '3 months';
  GET DIAGNOSTICS v_quote_ip = ROW_COUNT;

  UPDATE license_reset_log SET ip_address = NULL
   WHERE ip_address IS NOT NULL AND created_at < now() - interval '3 months';
  GET DIAGNOSTICS v_reset_ip = ROW_COUNT;

  UPDATE affiliate_clicks SET ip_hash = NULL, user_agent = NULL
   WHERE (ip_hash IS NOT NULL OR user_agent IS NOT NULL) AND created_at < now() - interval '3 months';
  GET DIAGNOSTICS v_clicks = ROW_COUNT;

  -- 비회원 문의·견적 요청: 3년
  -- ponytail: 회원 고객지원(support_tickets·첨부 파일)은 저장소 파일을 API로 지워야 해 여기서 못 한다 —
  --           처음 3년이 차는 2029년 전에 서버 작업으로 추가할 것.
  DELETE FROM inquiries WHERE created_at < now() - interval '3 years';
  GET DIAGNOSTICS v_inq_del = ROW_COUNT;

  DELETE FROM quote_requests WHERE created_at < now() - interval '3 years';
  GET DIAGNOSTICS v_quote_del = ROW_COUNT;

  DELETE FROM contact_rate_limit WHERE window_start < now() - interval '1 day';
  GET DIAGNOSTICS v_rate = ROW_COUNT;

  RETURN jsonb_build_object(
    'session_ip_cleared', v_sessions, 'inquiry_ip_cleared', v_inq_ip, 'quote_ip_cleared', v_quote_ip,
    'reset_log_ip_cleared', v_reset_ip, 'affiliate_click_cleared', v_clicks,
    'inquiries_deleted', v_inq_del, 'quotes_deleted', v_quote_del, 'rate_limit_deleted', v_rate);
END;
$$;

-- 서버 내부(예약 작업)에서만 — 사이트 방문자·회원 권한으로는 부를 수 없게
REVOKE ALL ON FUNCTION public.purge_expired_personal_data() FROM PUBLIC, anon, authenticated;

-- 매일 한국시간 04:30(UTC 19:30)에 실행. 같은 이름이 있으면 덮어쓴다(재실행 안전).
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
SELECT cron.schedule('purge-expired-personal-data', '30 19 * * *', 'SELECT public.purge_expired_personal_data()');
