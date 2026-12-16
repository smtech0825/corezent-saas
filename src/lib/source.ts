/**
 * @파일: lib/source.ts
 * @설명: Fumadocs 콘텐츠 로더.
 *        - blog : 블로그(blog) — baseUrl '/blog' (목록·상세)
 *        사용 설명서는 원고에서 만든 /guide(scripts/build-guide.mjs)라 여기 없다(/docs는 2026-12-16 삭제).
 *        생성물 `.source`는 저장소 루트의 빌드 산출물이라 상대경로로 참조한다.
 *        (이 저장소는 `@/*` → `src/*` 매핑이라 `@/.source` 별칭을 쓸 수 없다)
 */
import { blog as blogPosts } from '../../.source'
import { loader } from 'fumadocs-core/source'
import { createMDXSource } from 'fumadocs-mdx'

/** 블로그 소스 — /blog 목록·상세, sitemap이 사용한다 */
export const blog = loader({
  baseUrl: '/blog',
  source: createMDXSource(blogPosts),
})
