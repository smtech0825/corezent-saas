'use client'

/**
 * @컴포넌트: ManualList
 * @설명: 사용 설명서 쪽 목록 — 장마다 쪽을 차례대로. 쪽마다 보임/숨김·위로·아래로·수정·삭제.
 *        처리가 끝나면 서버에서 목록을 다시 받는다(실패하면 화면을 바꾸지 않는다).
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { ArrowUp, ArrowDown, Pencil, Trash2, Video } from 'lucide-react'
import { useConfirm } from '@/components/admin/ConfirmDialog'
import { runAdminAction } from '@/app/admin/_lib/runAdminAction'
import { toggleManualPage, moveManualPage, deleteManualPage } from './actions'

export interface ManualRow {
  id: string
  chapter: string
  slug: string
  title: string
  is_visible: boolean
  order_index: number
  video_url: string | null
}

interface Props {
  rows: ManualRow[]
  chapters: { key: string; title: string; group?: string }[]
}

const ICON_BTN = 'p-1.5 text-ink-faint hover:text-ink rounded-lg hover:bg-paper-shade disabled:opacity-30 disabled:hover:bg-transparent'

export default function ManualList({ rows, chapters }: Props) {
  const router = useRouter()
  const confirm = useConfirm()
  const [isPending, startTransition] = useTransition()

  /** 서버 기능을 돌리고, 성공하면 목록을 새로 받는다 */
  function run(label: string, fn: () => ReturnType<typeof toggleManualPage>) {
    if (isPending) return
    startTransition(async () => {
      const res = await runAdminAction(label, fn)
      if (res.status === 'ok') router.refresh()
    })
  }

  async function handleDelete(r: ManualRow) {
    const ok = await confirm({
      title: '이 쪽을 지울까요?',
      rows: [{ label: '제목', value: r.title }, { label: '주소', value: `/docs/${r.slug}` }],
      body: '지우면 되돌릴 수 없습니다. 잠시 사이트에서 빼려는 것이면 「보임」을 눌러 숨김으로 바꿔 주세요.',
      action: '쪽 삭제',
      danger: true,
    })
    if (ok) run('쪽 삭제', () => deleteManualPage(r.id))
  }

  let lastGroup: string | undefined
  return (
    <div className="space-y-5">
      {isPending && <p className="text-xs text-mark">저장 중…</p>}
      {chapters.map((ch) => {
        const list = rows.filter((r) => r.chapter === ch.key)
        const groupHead = ch.group && ch.group !== lastGroup ? ch.group : null
        lastGroup = ch.group
        return (
          <div key={ch.key} className="space-y-2">
            {groupHead && <p className="text-xs font-semibold text-ink-faint pt-2">{groupHead}</p>}
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">{ch.title}</h2>
              <Link href={`/admin/content/manual/new?chapter=${ch.key}`} className="text-xs text-ink-soft hover:text-mark underline underline-offset-4">
                이 장에 쪽 추가
              </Link>
            </div>
            {list.length === 0 ? (
              <p className="text-sm text-ink-faint border border-dashed border-rule rounded-card px-4 py-3">아직 쪽이 없습니다.</p>
            ) : (
              <ul className="border border-rule bg-paper-raised rounded-card divide-y divide-rule">
                {list.map((r, i) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <Link href={`/admin/content/manual/${r.id}`} className={`text-sm font-medium break-keep hover:text-mark ${r.is_visible ? 'text-ink' : 'text-ink-faint'}`}>
                        {r.title}
                      </Link>
                      <p className="text-xs text-ink-faint truncate flex items-center gap-1.5">
                        /docs/{r.slug}
                        {r.video_url && <span className="inline-flex items-center gap-0.5 text-ink-soft"><Video size={12} aria-hidden /> 동영상</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => run('보임/숨김 변경', () => toggleManualPage(r.id, !r.is_visible))}
                        disabled={isPending}
                        title={r.is_visible ? '누르면 숨김' : '누르면 보임'}
                        className={`text-[10px] font-semibold px-2 py-1 rounded-full border disabled:opacity-50 ${r.is_visible ? 'text-ok bg-ok-soft border-ok/20' : 'text-ink-soft bg-paper-shade border-rule'}`}
                      >
                        {r.is_visible ? '보임' : '숨김'}
                      </button>
                      <button onClick={() => run('순서 변경', () => moveManualPage(r.id, 'up'))} disabled={isPending || i === 0} title="위로" aria-label={`${r.title} 위로`} className={ICON_BTN}><ArrowUp size={13} /></button>
                      <button onClick={() => run('순서 변경', () => moveManualPage(r.id, 'down'))} disabled={isPending || i === list.length - 1} title="아래로" aria-label={`${r.title} 아래로`} className={ICON_BTN}><ArrowDown size={13} /></button>
                      <Link href={`/admin/content/manual/${r.id}`} title="수정" aria-label={`${r.title} 수정`} className={ICON_BTN}><Pencil size={13} /></Link>
                      <button onClick={() => handleDelete(r)} disabled={isPending} title="삭제" aria-label={`${r.title} 삭제`} className="p-1.5 text-ink-faint hover:text-danger rounded-lg hover:bg-danger-soft disabled:opacity-50"><Trash2 size={13} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
