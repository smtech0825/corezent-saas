import type { NextConfig } from 'next'
import { withBotId } from 'botid/next/config'
import { createMDX } from 'fumadocs-mdx/next'

// Fumadocs MDX 래퍼 — content/blog의 MDX를 빌드 파이프라인에 연결(source.config.ts 기준)
const withMDX = createMDX()

const nextConfig: NextConfig = {
  // 견적서 PDF 자산(한글 폰트·도장) — 라우트가 fs로 읽으므로 서버리스 번들에 명시적으로 포함
  outputFileTracingIncludes: {
    '/api/admin/quotes/issue': ['./src/assets/quotation/**/*'],
    // 소셜 미리보기 이미지(og:image)도 같은 한글 폰트를 fs로 읽는다.
    // ⚠️ 경로별로 등록해야 한다 — 빠뜨리면 로컬에선 멀쩡하고 운영에서만 한글이 사라진다.
    //    opengraph-image.tsx를 새로 추가하면 여기에도 한 줄 추가할 것.
    '/opengraph-image': ['./src/assets/quotation/fonts/**/*'],
    '/security/opengraph-image': ['./src/assets/quotation/fonts/**/*'],
    '/public-sector/opengraph-image': ['./src/assets/quotation/fonts/**/*'],
    // 계좌이체 지니워크 라이선스 안내 메일의 가이드 PDF 첨부(lib/license-mail.ts가 fs로 읽는다).
    '/api/admin/orders/confirm-deposit': ['./src/assets/guides/*.pdf'],
    '/admin/orders/[id]': ['./src/assets/guides/*.pdf'],
  },
  // 서버 액션 본문 한도 — 기본 1MB라 5MB 첨부(고객 문의)가 폼 안내와 달리 413으로 끊긴다.
  // 5MB 파일 + 폼 오버헤드 여유로 6mb. (호스팅 자체 요청 한도는 비회원 폼과 동일한 기존 조건)
  experimental: {
    serverActions: { bodySizeLimit: '6mb' },
  },
  images: {
    formats: ['image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http',  hostname: '**' },
    ],
  },
  // 대표 도메인은 www.corezent.com — apex(corezent.com)로 들어온 요청은 301로 정규화
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'corezent.com' }],
        destination: 'https://www.corezent.com/:path*',
        permanent: true,
      },
      // 예전 사용 설명서(/docs, 2026-12-16 삭제) — 예전 메일·즐겨찾기·검색 결과로 들어와도 새 설명서로 보낸다
      { source: '/docs', destination: '/guide', permanent: true },
      { source: '/docs/:path*', destination: '/guide', permanent: true },
    ]
  },
}

export default withBotId(withMDX(nextConfig))
