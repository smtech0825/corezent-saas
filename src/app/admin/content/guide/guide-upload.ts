/**
 * @파일: admin/content/guide/guide-upload.ts
 * @설명: 관리자 「사용 설명서」 화면(브라우저)의 그림 다루기 — PNG 크기·내용 지문 읽기, guide 보관함에 올리기.
 *        그림은 서버를 거치지 않고 보관함에 바로 올린다(함수 본문 4.5MB 한도). 쓰기는 관리자만 된다(076 정책).
 *        ⚠️ 브라우저 전용(File·crypto.subtle).
 */
import { createClient } from '@/lib/supabase/client'
import { webName, GuideError, type GuideImage } from '@/lib/guide-manuscript'

export type PngInfo = { w: number; h: number; sha: string }

/**
 * @함수명: readPng
 * @설명: PNG 파일 머리에서 가로·세로를 읽고, 내용 지문(SHA-256)을 만듭니다(같은 그림은 다시 올리지 않으려고).
 * @매개변수: file - 고른 파일
 */
export async function readPng(file: File): Promise<PngInfo> {
  const buf = await file.arrayBuffer()
  const b = new Uint8Array(buf)
  if (b.length < 24 || String.fromCharCode(b[1], b[2], b[3]) !== 'PNG') throw new GuideError(`PNG 그림이 아닙니다 : ${file.name}`)
  if (file.size > 5 * 1024 * 1024) throw new GuideError(`그림이 5MB보다 큽니다 : ${file.name}`)
  const view = new DataView(buf)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
  const sha = Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('')
  return { w: view.getUint32(16), h: view.getUint32(20), sha }
}

/**
 * @함수명: uploadGuideImage
 * @설명: 그림 하나를 guide 보관함의 새 폴더(stamp)에 올립니다. 주소가 매번 새로워 예전 그림이 캐시로 남지 않는다.
 * @매개변수: name - 원고 그림 이름(그림_06-11.png) / file - 파일 / info - readPng 결과 / stamp - 이번 올리기 폴더 이름(숫자)
 * @반환값: 원고에 붙일 그림 정보
 */
export async function uploadGuideImage(name: string, file: File, info: PngInfo, stamp: string): Promise<GuideImage> {
  const path = `${stamp}/${webName(name)}`
  const { error } = await createClient()
    .storage.from('guide')
    .upload(path, file, { contentType: 'image/png', upsert: true, cacheControl: '31536000' })
  if (error) {
    console.error('[guide] 그림 올리기 실패:', name, error.message)
    throw new GuideError(`그림을 올리지 못했습니다 : ${name} — 로그인 상태를 확인한 뒤 다시 시도해 주세요.`)
  }
  return { path, ...info }
}

/** 보관함 그림의 공개 주소(브라우저용) */
export function guideImagePublicUrl(path: string): string {
  return createClient().storage.from('guide').getPublicUrl(path).data.publicUrl
}
