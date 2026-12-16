/**
 * @파일: lib/guide-manuscript.ts
 * @설명: 사용 설명서 원고(.md)를 웹 설명서(/guide) 블록으로 바꾸고, 관리자 편집용으로 장·절 조각으로 나눕니다.
 *        - 글은 원고 그대로 옮긴다(문장 수정·삭제·추가 없음). 빼는 것은 세 가지뿐:
 *          맨 앞 「원고 표기 약속」 상자, 맨 끝 「원고 메모」, 그림 블록의 「그림 파일」「확대 그림」 줄 글자.
 *        - 원고 모양이 예상과 다르면 GuideError로 멈춘다(추측해서 옮기지 않기 위해). 관리자 화면이 그 문장을 그대로 보여 준다.
 *        - 원고는 DB(guide_docs, 마이그레이션 076)에 있고, 그림은 guide 보관함에 있다(2026-12-16부터).
 *        ⚠️ 서버·브라우저 공용(관리자 미리보기도 쓴다) — 'marked' 말고 다른 모듈을 import하지 말 것.
 */
import { Marked } from 'marked'

/** 원고의 그림 하나 — 보관함 안 경로·크기·내용 지문(같은 그림은 다시 올리지 않으려고) */
export type GuideImage = { path: string; w: number; h: number; sha: string }
/** 원고 그림 이름(그림_06-11.png) → 그림 */
export type GuideImages = Record<string, GuideImage>

export type GuideBlock =
  | { type: 'heading'; level: number; id: string | null; html: string; star: boolean }
  | { type: 'html'; html: string }
  | { type: 'figure'; title: string; images: { name: string; w: number; h: number; zoom: boolean }[]; nums: string[] }

export type TocItem = { id: string; title: string; star: boolean; children: TocItem[] }

export type ParsedGuide = { version: string; toc: TocItem[]; blocks: GuideBlock[]; used: string[] }

/** 원고 모양이 틀렸을 때의 오류 — message는 관리자에게 그대로 보여 줄 한국어 문장 */
export class GuideError extends Error {}

function fail(msg: string): never {
  throw new GuideError(msg)
}

/** 원고의 그림 이름 모양 : 그림_03-02.png, 그림_03-02_2.png, 그림_03-02_확대.png */
export const GUIDE_IMAGE_NAME_RE = /^그림_(\d{2}-\d{2})(_\d)?(_확대)?\.png$/

/**
 * @함수명: webName
 * @설명: 원고의 그림 이름을 주소용 이름으로 바꿉니다. 그림_03-02_확대.png → 03-02-zoom.png
 * @매개변수: name - 원고에 적힌 그림 파일 이름
 * @반환값: 주소용 파일 이름
 */
export function webName(name: string): string {
  const m = name.match(GUIDE_IMAGE_NAME_RE)
  if (!m) fail(`그림 이름 모양이 다릅니다 : ${name} (예: 그림_06-12.png, 그림_06-12_2.png, 그림_06-12_확대.png)`)
  return m[1] + (m[2] ? '-' + m[2].slice(1) : '') + (m[3] ? '-zoom' : '') + '.png'
}

const marked = new Marked({
  gfm: true,
  breaks: true, // 원고의 「Q.」 줄 다음 답 줄처럼 줄을 바꾼 곳은 화면에서도 줄을 바꾼다
  renderer: {
    // 💡·⚠️ 상자는 색 띠 안내 상자로, 그 밖의 인용은 그대로
    blockquote({ tokens }) {
      const body = this.parser.parse(tokens)
      const raw = tokens.map((t) => t.raw).join('').trimStart()
      if (raw.startsWith('💡')) return `<div class="gd-note gd-note-tip" role="note">${body}</div>\n`
      if (raw.startsWith('⚠️')) return `<div class="gd-note gd-note-warn" role="note">${body}</div>\n`
      return `<blockquote>${body}</blockquote>\n`
    },
  },
})

/** 원고 조각을 HTML로 — 표는 휴대폰에서 옆으로 밀어 보게 감싼다 */
function renderMd(md: string): string {
  return (marked.parse(md) as string)
    .replace(/<table>/g, '<div class="gd-table"><table>')
    .replace(/<\/table>/g, '</table></div>')
}

/** 줄바꿈을 \n 하나로 맞춘다(DB에는 이 모양으로 넣는다) */
export function normalizeManuscript(md: string): string {
  return md.replace(/\r\n?/g, '\n')
}

/**
 * @함수명: splitSections
 * @설명: 원고를 제목(#·##·###) 줄마다 잘라 관리자 편집 조각으로 나눕니다. 기능(####)은 절 안에 들어간다.
 *        조각을 '\n'으로 이으면 원래 원고와 글자 하나까지 같다(joinSections).
 * @매개변수: md - 원고 전체
 * @반환값: 조각 목록
 */
export function splitSections(md: string): string[] {
  const lines = normalizeManuscript(md).split('\n')
  const out: string[][] = []
  for (const line of lines) {
    if (/^#{1,3} /.test(line) || out.length === 0) out.push([])
    out[out.length - 1].push(line)
  }
  return out.map((l) => l.join('\n'))
}

/** splitSections의 반대 */
export function joinSections(sections: string[]): string {
  return sections.join('\n')
}

/** 조각의 첫 줄(제목)에서 # 표시를 뺀 이름 */
export function sectionTitle(section: string): string {
  return section.split('\n')[0].replace(/^#+ /, '').trim() || '(제목 없음)'
}

/**
 * @함수명: parseManuscript
 * @설명: 원고를 목차·본문 블록으로 바꿉니다.
 * @매개변수: md - 원고(전체, 또는 fragment면 조각) / sizes - 그림 이름 → 크기(없는 그림을 부르면 멈춘다)
 *           / fragment - 관리자 미리보기용 조각이면 true(앞뒤 원고 표기 약속·메모 검사와 목차를 건너뛴다)
 * @반환값: 판 번호·목차·블록·쓴 그림 이름
 */
export function parseManuscript(
  md: string,
  sizes: Record<string, { w: number; h: number }>,
  { fragment = false }: { fragment?: boolean } = {},
): ParsedGuide {
  const all = normalizeManuscript(md).split('\n')
  let lines = all
  let version = ''

  if (!fragment) {
    // ── 원고에서 옮길 범위 자르기 ──
    const start = all.indexOf('## 차례')
    const memo = all.findIndex((l) => l.startsWith('## 원고 메모'))
    if (start < 0 || memo < 0) fail('「## 차례」 줄이나 「## 원고 메모」 줄을 찾지 못했습니다.')
    // 앞부분: 제목(# … (원고))·「원고 표기 약속」 상자·구분선만 있어야 한다
    const head = all.slice(0, start).filter((l) => l.trim())
    if (!head[0]?.startsWith('# ') || !head.slice(1, -1).every((l) => l.startsWith('>')) || head.at(-1) !== '---') {
      fail('「## 차례」 앞에는 제목·원고 표기 약속(> 로 시작하는 줄)·구분선(---)만 있어야 합니다.')
    }
    version = head.join('\n').match(/기준 판 : 지니워크 (\d+(?:\.\d+)+)/)?.[1] ?? ''
    if (!version) fail('원고 표기 약속에서 「기준 판 : 지니워크 0.19.4」 같은 줄을 찾지 못했습니다.')
    // 뒷부분: 원고 메모 바로 앞의 구분선까지 뺀다
    let end = memo
    while (end > start && !all[end - 1].trim()) end--
    if (all[end - 1] !== '---') fail('「## 원고 메모」 바로 앞에 구분선(---)이 없습니다.')
    lines = all.slice(start, end - 1)
  }

  // ── 줄을 훑어 제목·그림·글 블록으로 나누기 ──
  const blocks: GuideBlock[] = []
  const toc: TocItem[] = []
  const ids = new Set<string>()
  const used: string[] = []
  let buf: string[] = []
  const flush = () => {
    const text = buf.join('\n').trim()
    if (text) blocks.push({ type: 'html', html: renderMd(text) })
    buf = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const h = line.match(/^(#{2,4}) (.+)$/)
    if (h) {
      flush()
      const level = h[1].length
      let text = h[2]
      const star = text.endsWith(' ★주력')
      if (star) text = text.slice(0, -' ★주력'.length)
      // 번호 있는 제목만 주소(#)를 단다 : 1장 → 1, 1-3. → 1-3, 6-8-4. → 6-8-4
      const num = text.match(/^(\d)장\. /)?.[1] ?? text.match(/^(\d-\d(?:-\d)?)\. /)?.[1] ?? null
      if (num) {
        if (ids.has(num)) fail(`같은 번호의 제목이 두 번 있습니다 : ${num}`)
        ids.add(num)
        const depth = num.split('-').length // 1=장, 2=절, 3=기능
        const item: TocItem = { id: num, title: text, star, children: [] }
        if (!fragment) {
          if (depth === 1) toc.push(item)
          else {
            const parent = depth === 2 ? toc.at(-1) : toc.at(-1)?.children.at(-1)
            if (!parent) fail(`「${text}」 앞에 ${depth === 2 ? '장' : '절'} 제목이 없습니다.`)
            parent.children.push(item)
          }
        }
      }
      blocks.push({ type: 'heading', level, id: num, html: marked.parseInline(text) as string, star })
      continue
    }
    if (line.startsWith('【그림 ')) {
      flush()
      const title = line
      const files: string[] = []
      let zooms: string[] = []
      let numbers: string | null = null
      while (lines[i + 1]?.startsWith('- ')) {
        const m = lines[++i].match(/^- (그림 파일|확대 그림|번호) : (.+)$/)
        if (!m) fail(`그림 블록 안에 모르는 줄이 있습니다 : ${lines[i]} (쓸 수 있는 줄 : 「- 그림 파일 : 」「- 확대 그림 : 」「- 번호 : 」)`)
        if (m[1] === '그림 파일') files.push(...m[2].split(', '))
        else if (m[1] === '확대 그림') zooms = m[2].split(', ')
        else numbers = m[2]
      }
      if (!files.length || numbers === null) fail(`그림 블록에 「- 그림 파일 : 」 줄이나 「- 번호 : 」 줄이 없습니다 : ${title}`)
      // 확대 그림은 같은 이름의 본 그림 바로 아래, 짝이 없으면 본 그림들 끝에 붙인다
      const order: { name: string; zoom: boolean }[] = []
      for (const f of files) {
        order.push({ name: f, zoom: false })
        for (const z of zooms) if (z.replace('_확대', '') === f) order.push({ name: z, zoom: true })
      }
      for (const z of zooms) if (!order.some((o) => o.name === z)) order.push({ name: z, zoom: true })
      const images = order.map(({ name, zoom }) => {
        webName(name) // 이름 모양 검사
        const size = sizes[name]
        if (!size) fail(`그림 파일이 없습니다 : ${name} — 그림을 함께 올려 주세요.`)
        if (used.includes(name)) fail(`같은 그림을 두 번 불렀습니다 : ${name}`)
        used.push(name)
        return { name, w: size.w, h: size.h, zoom }
      })
      // 「번호」 줄은 ①②… 앞에서만 나눠 칸을 띄운다(글자는 그대로)
      const nums = numbers.split(/(?=[①-⑳])/).map((s) => s.trim()).filter(Boolean)
      blocks.push({ type: 'figure', title, images, nums })
      continue
    }
    buf.push(line)
  }
  flush()

  return { version, toc, blocks, used }
}
