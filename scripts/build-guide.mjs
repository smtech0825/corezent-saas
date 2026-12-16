/**
 * @파일: scripts/build-guide.mjs
 * @설명: 지니워크 사용 설명서 원고(.md)와 그림 폴더를 웹 페이지(/guide)용 자료로 바꿉니다.
 *        - 글은 원고 그대로 옮긴다(문장 수정·삭제·추가 없음). 빼는 것은 사양서가 정한 세 가지뿐:
 *          맨 앞 「원고 표기 약속」 상자, 맨 끝 「원고 메모」, 그림 블록의 「그림 파일」「확대 그림」 줄 글자.
 *        - 그림은 public/guide/ 에 주소용 이름(01-01.png, 03-02-2.png, 03-02-zoom.png)으로 복사한다.
 *          원본 폴더의 파일 이름은 건드리지 않는다.
 *        - 결과: src/app/guide/guide-data.json (목차·본문 블록·그림 크기)
 *        원고가 새로 오면 다시 돌린다: node scripts/build-guide.mjs "prompts/웹설명서_전달묶음"
 */
import fs from 'node:fs'
import path from 'node:path'
import { Marked } from 'marked'

const SRC_DIR = process.argv[2] ?? 'prompts/웹설명서_전달묶음'
const MD_PATH = path.join(SRC_DIR, '사용설명서_원고.md')
const IMG_DIR = path.join(SRC_DIR, '지니워크_설명서_그림', '표시본')
const OUT_JSON = 'src/app/guide/guide-data.json'
const OUT_IMG = 'public/guide'
const VERSION = '0.19.4'

/**
 * @함수명: fail
 * @설명: 원고 모양이 예상과 다르면 멈춥니다(추측해서 옮기지 않기 위해).
 * @매개변수: msg - 멈춘 까닭
 */
function fail(msg) {
  console.error('멈춤 : ' + msg)
  process.exit(1)
}

/**
 * @함수명: pngSize
 * @설명: PNG 파일 머리에서 가로·세로 크기를 읽습니다(그림 자리를 미리 잡아 #주소 이동이 어긋나지 않게).
 * @매개변수: file - PNG 경로
 * @반환값: [가로, 세로]
 */
function pngSize(file) {
  const b = fs.readFileSync(file)
  if (b.toString('ascii', 1, 4) !== 'PNG') fail('PNG가 아님 : ' + file)
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

/**
 * @함수명: webName
 * @설명: 원고의 그림 이름을 주소용 이름으로 바꿉니다. 그림_03-02_확대.png → 03-02-zoom.png
 * @매개변수: name - 원고에 적힌 그림 파일 이름
 * @반환값: 주소용 파일 이름
 */
function webName(name) {
  const m = name.match(/^그림_(\d{2}-\d{2})(_\d)?(_확대)?\.png$/)
  if (!m) fail('그림 이름 모양이 다름 : ' + name)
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

/**
 * @함수명: renderMd
 * @설명: 원고 조각(그림·제목 사이 글)을 HTML로 바꿉니다. 표는 휴대폰에서 옆으로 밀어 보게 감쌉니다.
 * @매개변수: md - 원고 조각
 * @반환값: HTML
 */
function renderMd(md) {
  return marked
    .parse(md)
    .replace(/<table>/g, '<div class="gd-table"><table>')
    .replace(/<\/table>/g, '</table></div>')
}

// ── 1. 원고에서 옮길 범위 자르기 ─────────────────────────────
const all = fs.readFileSync(MD_PATH, 'utf8').replace(/\r\n/g, '\n').split('\n')
const start = all.indexOf('## 차례')
const memo = all.findIndex((l) => l.startsWith('## 원고 메모'))
if (start < 0 || memo < 0) fail('「## 차례」나 「## 원고 메모」를 찾지 못함')
// 앞부분: 제목(# … (원고))·「원고 표기 약속」 상자·구분선만 있어야 한다
const head = all.slice(0, start).filter((l) => l.trim())
if (!head[0].startsWith('# ') || !head.slice(1, -1).every((l) => l.startsWith('>')) || head.at(-1) !== '---') {
  fail('차례 앞에 제목·원고 표기 약속·구분선 말고 다른 글이 있음')
}
// 뒷부분: 원고 메모 바로 앞의 구분선까지 뺀다
let end = memo
while (end > start && !all[end - 1].trim()) end--
if (all[end - 1] !== '---') fail('원고 메모 앞 구분선이 없음')
const lines = all.slice(start, end - 1)

// ── 2. 줄을 훑어 제목·그림·글 블록으로 나누기 ─────────────────
const blocks = []
const toc = []
const ids = new Set()
const usedImages = []
let buf = []
const flush = () => {
  const md = buf.join('\n').trim()
  if (md) blocks.push({ type: 'html', html: renderMd(md) })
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
      if (ids.has(num)) fail('주소 중복 : ' + num)
      ids.add(num)
      const depth = num.split('-').length // 1=장, 2=절, 3=기능
      const item = { id: num, title: text, star, children: [] }
      if (depth === 1) toc.push(item)
      else if (depth === 2) toc.at(-1).children.push(item)
      else toc.at(-1).children.at(-1).children.push(item)
    }
    blocks.push({ type: 'heading', level, id: num, html: marked.parseInline(text), star })
    continue
  }
  if (line.startsWith('【그림 ')) {
    flush()
    const title = line
    const files = []
    let zooms = []
    let numbers = null
    while (lines[i + 1]?.startsWith('- ')) {
      const m = lines[++i].match(/^- (그림 파일|확대 그림|번호) : (.+)$/)
      if (!m) fail('그림 블록 안에 모르는 줄 : ' + lines[i])
      if (m[1] === '그림 파일') files.push(...m[2].split(', '))
      else if (m[1] === '확대 그림') zooms = m[2].split(', ')
      else numbers = m[2]
    }
    if (!files.length || numbers === null) fail('그림 블록이 덜 됨 : ' + title)
    // 확대 그림은 같은 이름의 본 그림 바로 아래, 짝이 없으면 본 그림들 끝에 붙인다
    const order = []
    for (const f of files) {
      order.push({ name: f, zoom: false })
      for (const z of zooms) if (z.replace('_확대', '') === f) order.push({ name: z, zoom: true })
    }
    for (const z of zooms) if (!order.some((o) => o.name === z)) order.push({ name: z, zoom: true })
    const images = order.map(({ name, zoom }) => {
      const p = path.join(IMG_DIR, name)
      if (!fs.existsSync(p)) fail('그림 파일 없음 : ' + name)
      usedImages.push(name)
      const [w, h] = pngSize(p)
      return { src: '/guide/' + webName(name), w, h, zoom }
    })
    // 「번호」 줄은 ①②… 앞에서만 나눠 칸을 띄운다(글자는 그대로)
    const nums = numbers.split(/(?=[①-⑳])/).map((s) => s.trim()).filter(Boolean)
    blocks.push({ type: 'figure', title, images, nums })
    continue
  }
  buf.push(line)
}
flush()

// ── 3. 그림 복사(주소용 이름) ───────────────────────────────
const folder = fs.readdirSync(IMG_DIR).filter((f) => f.endsWith('.png'))
const unused = folder.filter((f) => !usedImages.includes(f))
if (new Set(usedImages).size !== usedImages.length) fail('같은 그림을 두 번 부름')
fs.rmSync(OUT_IMG, { recursive: true, force: true })
fs.mkdirSync(OUT_IMG, { recursive: true })
for (const f of usedImages) fs.copyFileSync(path.join(IMG_DIR, f), path.join(OUT_IMG, webName(f)))

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true })
fs.writeFileSync(OUT_JSON, JSON.stringify({ version: VERSION, toc, blocks }, null, 1) + '\n')

const count = (lv) => blocks.filter((b) => b.type === 'heading' && b.id && b.id.split('-').length === lv).length
console.log(
  `장 ${count(1)} · 절 ${count(2)} · 기능 ${count(3)} · 그림 블록 ${blocks.filter((b) => b.type === 'figure').length}` +
    ` · 그림 ${usedImages.length}장(폴더 ${folder.length}장, 안 쓴 그림 ${unused.length}장)`,
)
