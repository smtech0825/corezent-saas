/**
 * @파일: admin/content/guide/page.tsx
 * @설명: 관리자 「사용 설명서」 — 사이트 /guide 설명서를 바꾸는 곳(guide_docs, 마이그레이션 076).
 *        ① 원고 올리기(GuideUploadBox) ② 원고 내려받기(/api/admin/guide/manuscript) ③ 장·절 목록 → 하나씩 고치기(./edit).
 *        사용설명서.pdf는 여기 아니라 관리자 → 설정에서 바꾼다.
 */
import Link from 'next/link'
import { Download, Pencil } from 'lucide-react'
import { requireAdminPage } from '@/lib/require-admin'
import { getLatestGuideDoc } from '@/lib/guide-doc'
import { splitSections, sectionTitle } from '@/lib/guide-manuscript'
import { formatDateTimeKR } from '@/lib/datetime'
import PageContainer from '@/components/common/PageContainer'
import SaveAndViewButton from '@/app/admin/content/_components/SaveAndViewButton'
import GuideUploadBox from './GuideUploadBox'

export const dynamic = 'force-dynamic'
export const metadata = { title: '사용 설명서' }

export default async function GuideAdminPage() {
  await requireAdminPage()
  const doc = await getLatestGuideDoc()
  const sections = doc ? splitSections(doc.manuscript) : []

  return (
    <PageContainer variant="admin-form" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif text-ink">사용 설명서</h1>
          <p className="text-sm text-ink-soft mt-1 leading-relaxed">
            사이트 「사용 설명서」(/guide)의 글과 그림입니다. 원고를 통째로 올리거나, 아래 목록에서 장·절을 골라 고칩니다.
            저장하면 사이트에 바로 나옵니다. 사용설명서.pdf는 관리자 → 설정에서 바꿉니다.
          </p>
          {doc && (
            <p className="text-xs text-ink-faint mt-2">
              지금 판 : 기준 판 {doc.version} · {formatDateTimeKR(doc.created_at)} · {doc.note}
            </p>
          )}
        </div>
        <div className="flex gap-2 shrink-0">
          {doc && (
            <a
              href="/api/admin/guide/manuscript"
              className="inline-flex items-center justify-center gap-2 border border-rule hover:border-mark/40 text-ink-soft hover:text-ink font-semibold text-sm px-5 py-2.5 rounded-xl transition-colors"
            >
              <Download size={14} aria-hidden /> 원고 내려받기
            </a>
          )}
          <SaveAndViewButton url="/guide" />
        </div>
      </div>

      <GuideUploadBox baseId={doc?.id ?? null} images={doc?.images ?? {}} />

      <section className="border border-rule bg-paper-raised rounded-card p-5">
        <h2 className="text-base font-bold text-ink">장·절 고치기</h2>
        <p className="text-sm text-ink-soft mt-1">고칠 곳을 누르세요. 「사이트에 안 나옴」은 원고 머리말과 원고 메모입니다.</p>
        {sections.length === 0 ? (
          <p className="text-sm text-ink-soft mt-4">아직 원고가 없습니다. 위에서 원고를 먼저 올려 주세요.</p>
        ) : (
          <ol className="mt-4 divide-y divide-rule">
            {sections.map((s, i) => {
              const level = s.match(/^(#{1,3}) /)?.[1].length ?? 1
              const title = sectionTitle(s)
              const hidden = level === 1 || title.startsWith('원고 메모')
              return (
                <li key={i}>
                  <Link
                    href={`/admin/content/guide/edit?s=${i}`}
                    className={`group flex items-center gap-2 py-2.5 text-sm hover:text-mark ${level === 3 ? 'pl-6 text-ink-soft' : 'font-semibold text-ink'}`}
                  >
                    <span className="flex-1">{title}</span>
                    {hidden && <span className="text-xs font-normal text-ink-faint">사이트에 안 나옴</span>}
                    <Pencil size={14} className="text-ink-faint group-hover:text-mark" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </PageContainer>
  )
}
