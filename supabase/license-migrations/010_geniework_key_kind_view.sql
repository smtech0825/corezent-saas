-- ════════════════════════════════════════════════════════════════════════
-- 실행 대상: 지니워크 라이선스 전용 Supabase 프로젝트 (ecltbezstxufivhbhsjp)
--           ★ CoreZent 본체 프로젝트 아님 · 지니스톡(vpwm…) 아님
-- 목적   : Supabase 화면(Table Editor)에서 키를 구분·발급 월로 나눠 보는 「보기」 하나
--          (수정계획 5-4 · 대표님 선택 2026-12-13 「관리자 화면 + Supabase 보기 둘 다」)
-- 성격   : 데이터를 복사하거나 바꾸지 않는다 — license_keys·gw_org_licenses를 읽어서 보여 주기만 한다.
--          앱 인증·발급 함수는 이 보기를 쓰지 않는다(지워도 앱에 영향 없음: DROP VIEW public.license_keys_by_kind).
-- 구분 규칙: 관리자 화면 src/app/admin/gw-keys/_lib/keyRules.ts 의 keyKind와 같은 순서다 — 바꿀 때 둘 다.
--          시험 키(GW-TEST-) → 기관 표에 있음 → 무료 체험(tester·tester-admin)
--          → 사이트 구매(lemon_squeezy·bank_transfer) → 나머지 직접 발급
-- 보안   : security_invoker — 읽는 사람의 권한으로 읽는다(원본 표의 RLS가 그대로 걸린다).
--          그 위에 anon·authenticated 권한을 빼 둔다 — 앱 공개 키로는 이 보기를 읽을 수 없다.
--          Supabase 화면(관리자 계정)과 서버의 서비스 키로만 보인다.
-- 적용   : 2026-12-13 대표님 승인(「계속해」)으로 적용.
-- ════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW public.license_keys_by_kind
WITH (security_invoker = true) AS
SELECT
  CASE
    WHEN k.license_key LIKE 'GW-TEST-%' THEN '시험 키'
    WHEN o.license_key IS NOT NULL THEN '기관'
    WHEN k.source IN ('tester', 'tester-admin') THEN '무료 체험'
    WHEN k.source IN ('lemon_squeezy', 'bank_transfer') THEN '사이트 구매'
    ELSE '직접 발급'
  END AS "구분",
  to_char(k.issued_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') AS "발급 월",
  CASE
    WHEN NOT k.is_active THEN '중지'
    WHEN k.expires_at IS NOT NULL AND k.expires_at < now() THEN '만료'
    WHEN k.expires_at IS NOT NULL AND k.expires_at < now() + interval '30 days' THEN '곧 만료'
    ELSE '사용 중'
  END AS "상태",
  k.license_key AS "키",
  o.org_name AS "기관명",
  k.buyer_email AS "구매자 메일",
  k.tier AS "PC 수",
  (k.expires_at AT TIME ZONE 'Asia/Seoul')::date AS "만료일",
  (k.issued_at AT TIME ZONE 'Asia/Seoul')::timestamp(0) AS "발급 시각(한국)",
  k.source AS "출처",
  k.id AS "번호"
FROM public.license_keys k
LEFT JOIN public.gw_org_licenses o ON o.license_key = k.license_key
ORDER BY k.id DESC;

REVOKE ALL ON public.license_keys_by_kind FROM anon, authenticated, PUBLIC;

COMMENT ON VIEW public.license_keys_by_kind IS
  '키를 구분(시험 키·기관·무료 체험·사이트 구매·직접 발급)과 발급 월로 나눠 보는 읽기 전용 보기. 관리자 화면 keyRules.keyKind와 같은 규칙. 010 마이그레이션.';
