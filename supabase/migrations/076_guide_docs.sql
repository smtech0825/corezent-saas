-- ============================================================
-- 076_guide_docs.sql
-- 대상 DB: 본체 Supabase (CoreZent 메인 프로젝트)
-- 설명: 웹 사용 설명서(/guide)를 관리자에서 바꿀 수 있게 원고를 DB로 옮긴다(대표님 승인 2026-12-16).
--   guide_docs : 설명서 원고 한 판이 한 줄. 사이트는 가장 최근 줄을 보여 준다.
--                고칠 때마다 새 줄을 넣고 예전 줄은 남긴다(되살리기용 — 지우지 않는다).
--     manuscript : 원고(.md) 전체 글 — 대표님 원고 파일과 같은 모양
--     images     : 원고의 그림 이름 → { path: 보관함 안 경로, w, h: 크기, sha: 내용 지문 }
--     version    : 원고의 「기준 판」 줄에서 읽은 판 번호(예: 0.19.4)
--     note       : 무엇을 했는지(원고 올리기 / ○○ 고침)
--   읽기·쓰기는 서버(service role)만 — 공개 정책을 두지 않는다.
--   guide 보관함 : 설명서 그림(PNG, 5MB 이하). 공개 읽기, 쓰기는 관리자만(manuals 보관함과 같은 형태).
--   되돌리기: DROP TABLE public.guide_docs; 보관함은 Storage 화면에서 비운 뒤 지운다.
-- ============================================================

CREATE TABLE public.guide_docs (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  manuscript  text        NOT NULL,
  images      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  version     text        NOT NULL DEFAULT '',
  note        text        NOT NULL DEFAULT '',
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX guide_docs_created_idx ON public.guide_docs (created_at DESC);

ALTER TABLE public.guide_docs ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('guide', 'guide', true, 5242880, ARRAY['image/png'])
ON CONFLICT (id) DO NOTHING;

DO $$ BEGIN
  CREATE POLICY "guide_public_read" ON storage.objects FOR SELECT
    USING (bucket_id = 'guide');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "guide_admin_insert" ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'guide' AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "guide_admin_update" ON storage.objects FOR UPDATE
    USING (bucket_id = 'guide' AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "guide_admin_delete" ON storage.objects FOR DELETE
    USING (bucket_id = 'guide' AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
