-- ============================================================
-- 079_naver_link_state.sql
-- 대상 DB: 본체 Supabase
-- 설명: 네이버로 들어온 사람을 기존 회원에 자동으로 연결하지 않기 위한 조회 함수(대표님 결정 2026-12-23).
--   읽기만 한다. 'linked' = 이미 이 네이버 계정이 연결된 회원이 있음(그대로 로그인)
--   'taken' = 연결은 없는데 같은 이메일의 회원이 있음(막는다) / 'new' = 둘 다 없음(새 가입)
--   ★ 회원 이메일뿐 아니라 로그인 수단(identities)의 이메일도 본다. 가입 뒤 이메일을 바꾼 회원도 Supabase는 예전 소셜 이메일로 연결한다.
--   쓰는 곳: app/api/auth/naver/userinfo/route.ts. 서버(service_role)만 부를 수 있다.
-- 되돌리기: db-backup/2026-12-23_네이버연결확인079_되돌리기.sql (코드를 먼저 되돌린 뒤 실행)
-- ============================================================

CREATE FUNCTION public.naver_link_state(p_sub text, p_email text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM auth.identities i WHERE i.provider = 'custom:naver' AND i.provider_id = p_sub) THEN 'linked'
    WHEN EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)))
      OR EXISTS (SELECT 1 FROM auth.identities i WHERE lower(i.identity_data ->> 'email') = lower(btrim(p_email))) THEN 'taken'
    ELSE 'new'
  END
$$;
REVOKE ALL ON FUNCTION public.naver_link_state(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.naver_link_state(text, text) TO service_role;
