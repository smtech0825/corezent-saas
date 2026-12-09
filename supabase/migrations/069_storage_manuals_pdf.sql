-- ============================================================
-- 069_storage_manuals_pdf.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 사용설명서 보관함(manuals)에 PDF도 올릴 수 있게 한다(064는 HTML만 허용).
--       대표님이 만든 최신 설명서가 PDF라, /manual 중계가 PDF도 그대로 보여준다(2026-12-09).
--       쓰기 권한(관리자만)은 064 그대로 — 바꾸지 않는다.
-- ============================================================

UPDATE storage.buckets
SET allowed_mime_types = ARRAY['text/html', 'application/pdf']
WHERE id = 'manuals';
