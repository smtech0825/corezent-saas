-- ============================================================
-- 075_drop_manual_pages.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 예전 웹 사용 설명서(/docs)의 쪽 표(manual_pages, 073)를 지운다(대표님 승인 2026-12-16).
--       사용 설명서는 원고에서 만든 /guide만 쓰고, /docs 주소는 /guide로 넘긴다(next.config redirects).
--       지우기 전 내용(3쪽 : api-keys, api-keys/claude, api-keys/gemini)은
--       db-backup/2026-12-16_manual_pages_삭제전_백업.sql에 INSERT로 남겼다.
--       ⚠️ /docs·관리자 편집 화면·검색 기능을 뺀 코드가 배포된 뒤에 실행한다(먼저 지우면 예전 화면이 오류).
-- ============================================================

DROP TABLE IF EXISTS public.manual_pages;
