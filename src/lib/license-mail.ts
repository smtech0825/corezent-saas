/**
 * @파일: lib/license-mail.ts
 * @설명: 계좌이체 지니워크 라이선스 안내 메일 — 키·사용 기간·시작 4단계·설치 파일·문의처를 담고
 *        빠른 시작 가이드 PDF(src/assets/guides)를 첨부하고, 사용 설명서는 사이트 링크(웹 페이지 /guide · PDF /manual)로 잇는다.
 *        (2026-12-16 대표님 : 사용 설명서 PDF 첨부 대신 링크 — 0.19.4 PDF가 14.8MB라 첨부하면 기관 메일에서 반송될 수 있다)
 *        설치 파일 주소는 상품의 최신 변경 이력(download_urls.windows)에서 읽는다 — 새 판을 올리면 메일도 따라간다.
 *        ⚠️ PDF는 서버리스 번들에 들어가야 한다 — next.config outputFileTracingIncludes에 호출 경로마다 등록.
 *        빠른 시작 가이드 PDF만 같은 폴더의 HTML이 원본: chrome --headless=new --no-pdf-header-footer
 *          --virtual-time-budget=20000 --print-to-pdf=<이름>.pdf file:///<저장소>/src/assets/guides/<이름>.html
 *        서버 전용 — 클라이언트에서 import 금지.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createAdminClient } from './supabase/admin'
import { sendEmail } from './email'
import { getSiteUrl } from './site'
import { DOWNLOAD_PRODUCT_SLUG } from './products'

/** 첨부할 가이드 — 저장소 파일 이름 · 고객이 받는 파일 이름 */
const GUIDES = [
  { file: 'geniework-quickstart.pdf', name: '지니워크_빠른시작가이드.pdf' },
]

/** 메일 본문에 값을 넣기 전 HTML 특수문자를 무해화한다 */
function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 사용 기간 끝을 한국 날짜로(예: 2027년 1월 7일) */
function fmtKstDate(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso))
}

/**
 * @함수명: loadMailExtras
 * @설명: 설치 파일 주소(최신 변경 이력)와 문의 메일 주소(관리자 설정)를 읽는다. 못 읽으면 빈 값.
 */
async function loadMailExtras(productId: string): Promise<{ installUrl: string; supportEmail: string }> {
  const admin = createAdminClient()
  const [{ data: cl }, { data: setting }] = await Promise.all([
    admin.from('changelogs').select('download_urls').eq('product_id', productId).eq('is_latest', true).maybeSingle(),
    admin.from('front_settings').select('value').eq('key', 'support_email').maybeSingle(),
  ])
  const urls = (cl?.download_urls ?? {}) as Record<string, string>
  return { installUrl: (urls.windows ?? '').trim(), supportEmail: String(setting?.value ?? '').trim() }
}

/**
 * @함수명: loadGuideAttachments
 * @설명: 첨부할 가이드 PDF를 읽는다. 하나라도 못 읽으면 읽은 것만 붙이고 missing=true로 알린다.
 */
async function loadGuideAttachments(): Promise<{ files: { filename: string; content: Buffer }[]; missing: boolean }> {
  const files: { filename: string; content: Buffer }[] = []
  for (const g of GUIDES) {
    try {
      files.push({ filename: g.name, content: await readFile(path.join(process.cwd(), 'src', 'assets', 'guides', g.file)) })
    } catch (err) {
      console.error(`[license-mail] 가이드 첨부 실패(${g.file}):`, err instanceof Error ? err.message : String(err))
    }
  }
  return { files, missing: files.length < GUIDES.length }
}

/** 본문 버튼 하나 */
function button(href: string, label: string, primary: boolean): string {
  const style = primary
    ? 'background:#1C3A6B;color:#ffffff;border:1px solid #1C3A6B;'
    : 'background:#ffffff;color:#1C3A6B;border:1px solid #9DB0CC;'
  return `<a href="${esc(href)}" style="display:inline-block;${style}font-size:14px;font-weight:700;padding:11px 22px;border-radius:8px;text-decoration:none;margin:0 8px 8px 0;">${esc(label)}</a>`
}

/**
 * @함수명: licenseMailHtml
 * @설명: 안내 메일 본문(한국어). 키는 전부 보여 준다 — 고객이 받아야 할 값이라 가리지 않는다.
 */
function licenseMailHtml(input: {
  userName: string; productLabel: string; keys: string[]; expiresAt: string | null
  installUrl: string; supportEmail: string; siteUrl: string
}): string {
  const who = input.userName ? `${esc(input.userName)}님, ` : ''
  const keyRows = input.keys.map((k) =>
    `<p style="margin:0 0 6px;font-size:19px;font-weight:700;color:#1C3A6B;letter-spacing:0.08em;font-family:Consolas,'Courier New',monospace;">${esc(k)}</p>`).join('')
  const period = input.expiresAt
    ? `<strong>${fmtKstDate(input.expiresAt)}</strong>까지 사용할 수 있습니다. 계좌이체는 자동 갱신되지 않으니, 기간이 끝나면 다시 구매해 주세요.`
    : '기간 제한 없이 사용할 수 있습니다.'
  const steps = [
    ['설치하기', '설치 파일(.exe)을 두 번 눌러 실행하면 설치가 끝납니다. 관리자 권한은 필요 없습니다(Windows 10·11).'],
    ['라이선스 인증', '앱을 켜고 위의 라이선스 키를 입력한 뒤 [인증하기]를 누릅니다.'],
    ['AI 키 등록', '[설정] → [API 키]에서 AI 키를 등록합니다. 키는 이 PC에만 암호화 저장됩니다.'],
    ['첫 문서 만들기', '홈에서 기능(예: 공문 작성)을 고르고 내용을 입력한 뒤 생성합니다.'],
  ].map(([t, d], i) =>
    `<tr><td style="vertical-align:top;padding:6px 12px 6px 0;font-weight:700;color:#1C3A6B;white-space:nowrap;">${i + 1}. ${t}</td><td style="padding:6px 0;color:#3B4654;">${d}</td></tr>`).join('')
  const buttons = (input.installUrl ? button(input.installUrl, '설치 파일 받기', true) : '')
    + button(`${input.siteUrl}/dashboard/licenses`, '대시보드에서 키 보기', !input.installUrl)
  const support = input.supportEmail
    ? `궁금한 점은 <a href="mailto:${esc(input.supportEmail)}" style="color:#1C3A6B;">${esc(input.supportEmail)}</a>로 메일 주시거나 대시보드 → 고객지원에 남겨 주세요.`
    : '궁금한 점은 대시보드 → 고객지원에 남겨 주세요.'

  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>지니워크 라이선스 안내</title></head>
<body style="margin:0;padding:0;background:#F4F1EA;font-family:'Malgun Gothic','Apple SD Gothic Neo',Arial,sans-serif;color:#23272E;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F4F1EA;padding:32px 0;"><tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #DED8CB;border-radius:14px;">
<tr><td style="padding:28px 36px 18px;border-bottom:1px solid #ECE6DA;"><p style="margin:0;font-size:20px;font-weight:700;color:#1C3A6B;">지니워크</p><p style="margin:4px 0 0;font-size:12px;color:#8A8F98;">CoreZent by SM Tech Co., Ltd.</p></td></tr>
<tr><td style="padding:28px 36px;font-size:15px;line-height:1.75;">
<h1 style="margin:0 0 12px;font-size:21px;color:#1C2733;">입금이 확인되어 라이선스를 보내 드립니다</h1>
<p style="margin:0 0 20px;color:#3B4654;">${who}<strong>${esc(input.productLabel)}</strong>를 구매해 주셔서 감사합니다.</p>
<div style="background:#F7F9FC;border:1px solid #D5DDE8;border-radius:10px;padding:18px 22px;margin:0 0 14px;text-align:center;">
<p style="margin:0 0 8px;font-size:12px;color:#6B7480;">라이선스 키${input.keys.length > 1 ? ` (${input.keys.length}개)` : ''}</p>${keyRows}</div>
<p style="margin:0 0 24px;font-size:14px;color:#3B4654;">${period}</p>
<h2 style="margin:0 0 8px;font-size:16px;color:#1C2733;">시작하는 방법</h2>
<table cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.6;margin:0 0 20px;">${steps}</table>
<div style="margin:0 0 20px;">${buttons}</div>
<p style="margin:0 0 8px;font-size:14px;color:#3B4654;">자세한 사용법은 첨부한 <strong>빠른 시작 가이드</strong>와 사이트의 <strong>사용 설명서</strong>(<a href="${esc(input.siteUrl)}/guide" style="color:#1C3A6B;">웹 페이지</a> · <a href="${esc(input.siteUrl)}/manual" style="color:#1C3A6B;">PDF 파일</a>)를 참고해 주세요. 키는 대시보드 → 라이선스에서도 언제든 다시 볼 수 있습니다.</p>
<p style="margin:0;font-size:14px;color:#3B4654;">${support}</p>
</td></tr>
<tr><td style="padding:16px 36px;border-top:1px solid #ECE6DA;font-size:12px;color:#8A8F98;">이 키는 구매하신 분만 쓰도록 보관해 주세요. · <a href="${esc(input.siteUrl)}" style="color:#8A8F98;">corezent.com</a></td></tr>
</table></td></tr></table></body></html>`
}

/**
 * @함수명: sendLicenseMail
 * @설명: 라이선스 안내 메일을 보낸다. 발송 실패는 그대로 던진다(호출부가 경고로 바꾼다).
 *        발송 성공·실패 기록은 sendEmail이 notification_logs에 남긴다.
 * @반환값: attachmentsMissing — 가이드 PDF를 하나라도 못 붙였으면 true
 */
export async function sendLicenseMail(input: {
  to: string; userName: string; productId: string; productName: string; optionLabel: string
  keys: string[]; expiresAt: string | null; orderId: string
}): Promise<{ attachmentsMissing: boolean }> {
  const [{ installUrl, supportEmail }, guides] = await Promise.all([loadMailExtras(input.productId), loadGuideAttachments()])
  const productLabel = `${input.productName.replace(/\s*:.*$/, '')}${input.optionLabel ? ` (${input.optionLabel})` : ''}`
  await sendEmail({
    to: input.to,
    subject: `[지니워크] 라이선스 키 안내 · 주문 #${input.orderId.slice(0, 8).toUpperCase()}`,
    html: licenseMailHtml({
      userName: input.userName, productLabel, keys: input.keys, expiresAt: input.expiresAt,
      installUrl, supportEmail, siteUrl: getSiteUrl(),
    }),
    attachments: guides.files,
  })
  return { attachmentsMissing: guides.missing }
}

/**
 * @함수명: sendTrialMail
 * @설명: 무료 체험 키 안내 메일(2026-12-14 수정계획 2-4). 키·마지막 날·설치 파일·사용 설명서를 담는다.
 *        PDF는 붙이지 않고 설명서 화면으로 잇는다(체험 화면 경로를 번들 첨부 목록에 늘리지 않으려고).
 *        AI 키 이야기는 넣지 않는다 — 체험 키의 앱 동작은 사이트에서 확인하지 못했다.
 *        발송 실패는 그대로 던진다(호출부가 기록만 하고 넘긴다 — 키는 화면에 이미 나와 있다).
 */
export async function sendTrialMail(input: { to: string; key: string; expiresAt: string | null }): Promise<void> {
  const { installUrl, supportEmail } = await loadMailExtras(await genieworkProductId())
  const siteUrl = getSiteUrl()
  const until = input.expiresAt ? `<strong>${fmtKstDate(input.expiresAt)}</strong>까지 PC 1대에서 써 볼 수 있습니다.` : 'PC 1대에서 써 볼 수 있습니다.'
  const steps = [
    ['설치하기', '설치 파일(.exe)을 두 번 눌러 실행하면 설치가 끝납니다(Windows 10·11).'],
    ['라이선스 인증', '프로그램을 처음 열면 나오는 칸에 위의 체험 키를 넣고 [인증하기]를 누릅니다.'],
  ].map(([t, d], i) =>
    `<tr><td style="vertical-align:top;padding:6px 12px 6px 0;font-weight:700;color:#1C3A6B;white-space:nowrap;">${i + 1}. ${t}</td><td style="padding:6px 0;color:#3B4654;">${d}</td></tr>`).join('')
  const buttons = (installUrl ? button(installUrl, '설치 파일 받기', true) : button(`${siteUrl}/download`, '설치 파일 받기', true))
    + button(`${siteUrl}/guide`, '사용 설명서', false)
  const support = supportEmail
    ? `궁금한 점은 <a href="mailto:${esc(supportEmail)}" style="color:#1C3A6B;">${esc(supportEmail)}</a>로 메일 주세요.`
    : '궁금한 점은 사이트의 문의하기에 남겨 주세요.'
  const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>지니워크 무료 체험 키</title></head>
<body style="margin:0;padding:0;background:#F4F1EA;font-family:'Malgun Gothic','Apple SD Gothic Neo',Arial,sans-serif;color:#23272E;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F4F1EA;padding:32px 0;"><tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #DED8CB;border-radius:14px;">
<tr><td style="padding:28px 36px 18px;border-bottom:1px solid #ECE6DA;"><p style="margin:0;font-size:20px;font-weight:700;color:#1C3A6B;">지니워크</p><p style="margin:4px 0 0;font-size:12px;color:#8A8F98;">CoreZent by SM Tech Co., Ltd.</p></td></tr>
<tr><td style="padding:28px 36px;font-size:15px;line-height:1.75;">
<h1 style="margin:0 0 12px;font-size:21px;color:#1C2733;">무료 체험 키를 보내 드립니다</h1>
<div style="background:#F7F9FC;border:1px solid #D5DDE8;border-radius:10px;padding:18px 22px;margin:0 0 14px;text-align:center;">
<p style="margin:0 0 8px;font-size:12px;color:#6B7480;">체험 키</p>
<p style="margin:0;font-size:19px;font-weight:700;color:#1C3A6B;letter-spacing:0.08em;font-family:Consolas,'Courier New',monospace;">${esc(input.key)}</p></div>
<p style="margin:0 0 24px;font-size:14px;color:#3B4654;">${until} 체험 키는 한 분당 한 번만 드립니다.</p>
<h2 style="margin:0 0 8px;font-size:16px;color:#1C2733;">시작하는 방법</h2>
<table cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.6;margin:0 0 20px;">${steps}</table>
<div style="margin:0 0 20px;">${buttons}</div>
<p style="margin:0 0 8px;font-size:14px;color:#3B4654;">받은 체험 키는 <a href="${esc(siteUrl)}/trial" style="color:#1C3A6B;">무료 체험 화면</a>에서 다시 볼 수 있습니다.</p>
<p style="margin:0;font-size:14px;color:#3B4654;">${support}</p>
</td></tr>
<tr><td style="padding:16px 36px;border-top:1px solid #ECE6DA;font-size:12px;color:#8A8F98;">이 키는 받으신 분만 쓰도록 보관해 주세요. · <a href="${esc(siteUrl)}" style="color:#8A8F98;">corezent.com</a></td></tr>
</table></td></tr></table></body></html>`
  await sendEmail({ to: input.to, subject: '[지니워크] 무료 체험 키 안내', html })
}

/** 지니워크 상품 번호 — 설치 파일 주소(최신 변경 이력)를 찾는 데 쓴다. 못 찾으면 빈 값(설치 버튼은 /download로) */
async function genieworkProductId(): Promise<string> {
  const { data } = await createAdminClient().from('products').select('id').eq('slug', DOWNLOAD_PRODUCT_SLUG).maybeSingle()
  return (data?.id as string | undefined) ?? ''
}
