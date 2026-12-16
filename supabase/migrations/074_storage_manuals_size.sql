-- ============================================================
-- 074_storage_manuals_size.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 사용설명서 보관함(manuals) 한 파일 한도를 5MB → 30MB로 올린다(2026-12-16).
--       대표님이 만든 0.19.4 사용설명서 PDF가 14.8MB라 5MB 한도로는 올라가지 않는다.
--       보는 사람에게는 /manual이 저장소 주소로 넘겨 보낸다(서버 함수 응답 4.5MB 한도 때문).
--       허용 형식(HTML·PDF, 069)과 쓰기 권한(관리자만, 064)은 그대로 — 바꾸지 않는다.
-- 되돌리기: UPDATE storage.buckets SET file_size_limit = 5242880 WHERE id = 'manuals';
-- ============================================================

UPDATE storage.buckets SET file_size_limit = 31457280 WHERE id = 'manuals';
