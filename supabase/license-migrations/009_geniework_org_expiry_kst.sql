-- ════════════════════════════════════════════════════════════════════════
-- 실행 대상: 지니워크 라이선스 전용 Supabase 프로젝트 (ecltbezstxufivhbhsjp)
--           ★ CoreZent 본체 프로젝트 아님 · 지니스톡(vpwm…) 아님
-- 목적   : 기관 키 만료 시각 바로잡기 — 「계약 종료일 밤 23:59:59(한국 시간)」
-- 원인   : 008의 식 `(contract_end + 1) AT TIME ZONE 'Asia/Seoul' - INTERVAL '1 second'`
--          은 날짜를 먼저 DB 세션 시간대(UTC)의 0시로 읽은 뒤 한국 시각으로 바꾼다.
--          그래서 「종료일 다음 날 08:59:59 UTC」(= 한국 다음 날 17:59:59)가 들어갔다
--          (2026-12-08 운영 실측 — 기관 10곳 전부). 화면 안내문은 처음부터
--          "그날 밤 23:59:59(한국)까지"였다.
-- 고침   : 날짜를 `::timestamp`(시간대 없는 0시)로 바꾼 뒤 한국 시각으로 읽는다.
--          세션 시간대가 무엇이든 같은 값이 나온다. 바뀐 것은 그 한 줄뿐이다.
-- 적용   : 2026-12-08 대표님 지시로 적용함(①·② 한 묶음, ③은 따로).
-- 함께 고침: 화면의 「복사용 SQL」(src/app/admin/org-license/_lib/orgLicenseSql.ts)과
--          정본 HTML(prompts·docs의 기관라이선스_발급_DB.html)의 같은 줄도 같은 날
--          대표님 지시로 이 식으로 바꿨다. 세 곳이 글자 단위로 같은지는
--          `node scripts/check-org-license-sql.mjs`로 본다.
--          ⚠️ 이 PC 밖에 따로 둔 발급 HTML 사본이 있으면 거기에는 예전 식이 남아 있다.
--          그 SQL로 발급한 키는 기관 라이선스 목록에 「계약과 다름」으로 뜬다.
-- ════════════════════════════════════════════════════════════════════════

-- ① 발급 함수 — 008과 같고 만료 식 한 줄만 다르다(권한은 CREATE OR REPLACE가 그대로 둔다)
CREATE OR REPLACE FUNCTION issue_org_license(
  p_license_key         text,
  p_org_name            text,
  p_biz_reg_no          text,
  p_contact_name        text,
  p_contact_phone       text,
  p_contact_email       text,
  p_contract_doc_no     text,
  p_pc_count            int,
  p_contract_start      date,
  p_contract_end        date,
  p_base_package_krw    bigint,
  p_extra_package_krw   bigint,
  p_extra_months_left   int,
  p_credit_start_month  text,
  p_ai_workspace_id     text,
  p_workspace_limit_usd numeric,
  p_fx_krw_per_usd      numeric,
  p_issuer_note         text
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  WITH 입력값 AS (
    SELECT
      p_license_key::text AS license_key,
      p_org_name::text AS org_name,
      p_biz_reg_no::text AS biz_reg_no,
      p_contact_name::text AS contact_name,
      p_contact_phone::text AS contact_phone,
      p_contact_email::text AS contact_email,
      p_contract_doc_no::text AS contract_doc_no,
      p_pc_count::int AS pc_count,
      p_contract_start::date AS contract_start,
      p_contract_end::date AS contract_end,
      p_base_package_krw::bigint AS base_package_krw,
      p_extra_package_krw::bigint AS extra_package_krw,
      p_extra_months_left::int AS extra_months_left,
      p_credit_start_month::text AS credit_start_month,
      p_ai_workspace_id::text AS ai_workspace_id,
      p_workspace_limit_usd::numeric AS workspace_limit_usd,
      p_fx_krw_per_usd::numeric AS fx_krw_per_usd,
      p_issuer_note::text AS issuer_note
  ),
  라이선스_등록 AS (
    INSERT INTO license_keys
      (license_key, tier, source, buyer_email, expires_at, is_active, product)
    SELECT
      license_key,
      pc_count || 'pc',
      'manual',
      NULLIF(contact_email, ''),
      -- ★ 008과 다른 한 줄: 종료일 밤 23:59:59 한국 시간(세션 시간대와 무관)
      ((contract_end + 1)::timestamp AT TIME ZONE 'Asia/Seoul') - INTERVAL '1 second',
      TRUE,
      'geniework'
    FROM 입력값
    RETURNING license_key
  )
  INSERT INTO gw_org_licenses (
    license_key, org_name, biz_reg_no,
    contact_name, contact_phone, contact_email, contract_doc_no,
    pc_count, contract_start, contract_end, status,
    base_package_krw, extra_package_krw, extra_months_left, extra_base_month,
    credit_start_month, ai_workspace_id, workspace_limit_usd, fx_krw_per_usd, issuer_note
  )
  SELECT
    license_key, org_name, NULLIF(biz_reg_no, ''),
    NULLIF(contact_name, ''), NULLIF(contact_phone, ''), NULLIF(contact_email, ''), NULLIF(contract_doc_no, ''),
    pc_count, contract_start, contract_end, 'active',
    base_package_krw, extra_package_krw, extra_months_left,
    to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM'),
    credit_start_month, NULLIF(ai_workspace_id, ''), workspace_limit_usd, fx_krw_per_usd, NULLIF(issuer_note, '')
  FROM 입력값;

  RETURN p_license_key;
END
$$;

-- ② 이미 발급된 기관 키 — 예전 식으로 들어간 줄만 새 값으로 옮긴다(18시간 당겨진다).
--    조건이 「예전 식 그대로인 줄」이라, 손으로 따로 고친 만료는 건드리지 않고 두 번 돌려도 안전하다.
UPDATE license_keys k
SET expires_at = ((o.contract_end + 1)::timestamp AT TIME ZONE 'Asia/Seoul') - INTERVAL '1 second'
FROM gw_org_licenses o
WHERE o.license_key = k.license_key
  AND k.expires_at = ((o.contract_end + 1)::timestamp AT TIME ZONE 'UTC') + INTERVAL '9 hours' - INTERVAL '1 second';

-- ③ 기관 1곳의 계약 PC 수 맞추기(대표님 확인: 2대가 맞다 — 키는 이미 2pc, 기관 표만 1이었다).
--    그 줄이 아직 「표 1 / 키 2pc」일 때만 바뀐다.
UPDATE gw_org_licenses o
SET pc_count = 2, updated_at = now()
FROM license_keys k
WHERE k.license_key = o.license_key
  AND k.id = 72 AND o.pc_count = 1 AND k.tier = '2pc';

-- ─── 확인 ────────────────────────────────────────────────────────────────
-- SELECT k.id, o.pc_count, k.tier, o.contract_end, k.expires_at AT TIME ZONE 'Asia/Seoul' AS "만료(한국)"
-- FROM gw_org_licenses o JOIN license_keys k USING (license_key) ORDER BY k.id;
--   → 만료(한국)이 전부 「종료일 23:59:59」, pc_count와 tier 숫자가 같으면 정상.
--
-- ─── 되돌리기 ────────────────────────────────────────────────────────────
-- 함수: 008_geniework_org_issue_rpc.sql 을 다시 실행한다.
-- 만료: UPDATE license_keys k
--       SET expires_at = ((o.contract_end + 1)::timestamp AT TIME ZONE 'UTC') + INTERVAL '9 hours' - INTERVAL '1 second'
--       FROM gw_org_licenses o WHERE o.license_key = k.license_key
--         AND k.expires_at = ((o.contract_end + 1)::timestamp AT TIME ZONE 'Asia/Seoul') - INTERVAL '1 second';
-- PC 수: UPDATE gw_org_licenses o SET pc_count = 1, updated_at = now()
--        FROM license_keys k WHERE k.license_key = o.license_key AND k.id = 72;
-- ════════════════════════════════════════════════════════════════════════
