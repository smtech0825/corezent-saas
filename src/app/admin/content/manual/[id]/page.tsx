/**
 * @파일: admin/content/manual/[id]/page.tsx
 * @설명: 사용 설명서 쪽 쓰기·고치기. 주소가 new면 새 쪽(?chapter=로 장을 미리 고를 수 있다).
 */

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdminPage } from '@/lib/require-admin'
import { MANUAL_CHAPTERS, manualChapter } from '@/lib/manual-chapters'
import PageContainer from '@/components/common/PageContainer'
import ManualForm from './ManualForm'
import type { ManualInput } from '../actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: '사용 설명서 쪽' }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ chapter?: string }> }

export default async function ManualEditPage({ params, searchParams }: Props) {
  await requireAdminPage()
  const { id } = await params
  const { chapter } = await searchParams
  const isNew = id === 'new'

  let initial: ManualInput = {
    chapter: chapter && manualChapter(chapter) ? chapter : MANUAL_CHAPTERS[0].key,
    slug: '', title: '', description: '', body: '', video_url: '', is_visible: false,
  }
  if (!isNew) {
    if (!UUID_RE.test(id)) notFound()
    const { data } = await createAdminClient().from('manual_pages')
      .select('chapter, slug, title, description, body, video_url, is_visible').eq('id', id).maybeSingle()
    if (!data) notFound()
    initial = { ...data, video_url: data.video_url ?? '' }
  }

  return (
    <PageContainer variant="admin-form" className="space-y-6">
      <div>
        <Link href="/admin/content/manual" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft size={14} /> 사용 설명서 목록
        </Link>
        <h1 className="text-2xl font-bold font-serif text-ink mt-2">{isNew ? '새 쪽 추가' : '쪽 고치기'}</h1>
      </div>
      <ManualForm
        id={isNew ? null : id}
        initial={initial}
        chapters={MANUAL_CHAPTERS.map((c) => ({ key: c.key, label: c.group ? `${c.group} · ${c.title}` : c.title }))}
      />
    </PageContainer>
  )
}
