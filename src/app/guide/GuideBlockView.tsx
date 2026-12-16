/**
 * @파일: app/guide/GuideBlockView.tsx
 * @설명: 설명서 블록 하나(제목·글·그림)를 그립니다. 공개 화면(/guide)과 관리자 미리보기가 함께 쓴다(같은 모습 보장).
 *        훅이 없어 서버·브라우저 어디서나 쓸 수 있다. 블록 HTML은 원고에서 만든 것이다(lib/guide-doc.ts에서 정제).
 */
import Image from 'next/image'
import type { GuideRenderBlock } from '@/lib/guide-doc'

/**
 * @함수명: GuideBlockView
 * @설명: 원고 블록 하나를 그립니다.
 * @매개변수: block - 블록 / unoptimized - 관리자 미리보기처럼 그림을 원본 그대로 보여 줄 때 true
 */
export default function GuideBlockView({ block, unoptimized = false }: { block: GuideRenderBlock; unoptimized?: boolean }) {
  if (block.type === 'heading') {
    const Tag = `h${block.level}` as 'h2' | 'h3' | 'h4'
    return (
      <Tag id={block.id ?? undefined}>
        <span className="gd-h-text" dangerouslySetInnerHTML={{ __html: block.html }} />
        {block.star && <span className="gd-badge">★주력</span>}
      </Tag>
    )
  }
  if (block.type === 'html') {
    return <div dangerouslySetInnerHTML={{ __html: block.html }} />
  }
  return (
    <figure className="gd-fig">
      <figcaption className="gd-fig-title">{block.title}</figcaption>
      {block.images.map((img) => (
        <a key={img.src} href={img.src} className="gd-zoom" target="_blank" rel="noopener">
          <Image
            src={img.src}
            width={img.w}
            height={img.h}
            alt={block.title}
            quality={85}
            unoptimized={unoptimized}
            sizes={`(min-width: 1024px) ${Math.min(img.w, 768)}px, 100vw`}
          />
        </a>
      ))}
      {block.nums.length > 0 && (
        <p className="gd-nums">
          {block.nums.map((n, i) => (
            <span key={i}>{n}</span>
          ))}
        </p>
      )}
    </figure>
  )
}
