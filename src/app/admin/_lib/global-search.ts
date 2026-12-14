'use server'

/**
 * @파일: admin/_lib/global-search.ts
 * @설명: 관리자 전체 검색(Ctrl+K) — 한 번 입력으로 회원·주문·구매 기록·지니워크 키·기관·회원 문의를 함께 찾는다
 *        (2026-12-14 수정계획 5-11).
 *        ★ 관리자 확인이 먼저다 — 통과하기 전에는 어떤 표도 읽지 않는다.
 *        ★ 검색어는 요청 본문으로만 받는다(주소에 남지 않음). 키는 앞 8자만 돌려준다(전체 키는 브라우저로 보내지 않음).
 *        묶음마다 최대 5개. 한 묶음이 실패해도 나머지는 보여 준다.
 */

import { requireAdminOrThrow } from '@/lib/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatMoney } from '@/lib/money'
import { fetchUserList } from '@/app/admin/users/query'
import { gwClient } from '@/app/admin/gw-keys/_lib/gwDb'
import { toLike } from '@/app/admin/gw-keys/_lib/keyQuery'
import { keyState, kstYmd, tierPcCount, KEY_STATE_VIEW } from '@/app/admin/gw-keys/_lib/keyRules'
import { ORG_STATUS_VIEW } from '@/app/admin/gw-orgs/_lib/orgRow'

/** 결과 한 줄 — title은 왼쪽(무엇), meta는 오른쪽(상태·날짜) */
export interface SearchItem { href: string; title: string; meta: string }
/** 묶음 하나 — failed면 「불러오지 못함」 표시 */
export interface SearchGroup { key: string; title: string; items: SearchItem[]; failed?: boolean }
export type SearchResult = { ok: true; groups: SearchGroup[] } | { ok: false; reason: string }

const LIMIT = 5
const ORDER_STATUS: Record<string, string> = {
  paid: '결제됨', pending: '대기 중', pending_deposit: '입금 대기', failed: '실패', refunded: '환불됨', cancelled: '취소됨',
}
const LICENSE_STATUS: Record<string, string> = { active: '활성', expired: '만료', revoked: '해지' }
const TICKET_STATUS: Record<string, string> = { open: '접수', answered: '답변됨', closed: '종료' }

/** 키 앞 8자만 */
const head8 = (key: string | null | undefined) => (!key ? '—' : key.length > 8 ? `${key.slice(0, 8)}…` : key)
/** 날짜 짧게(한국 날짜) */
const ymd = (iso: string | null | undefined) => { const d = kstYmd(iso); return d ? `${d.replace(/-/g, '. ')}.` : '—' }
/** to-one 관계를 하나로 */
function one<T>(v: unknown): T | null { return ((Array.isArray(v) ? v[0] : v) ?? null) as T | null }

/**
 * @함수명: orderIdRange
 * @설명: 주문번호 앞부분(화면의 #A1B2C3D4 등, 하이픈·# 무시, 16진수 4~32자)을 uuid 범위로 바꿉니다.
 *        uuid 칸은 글자 검색(LIKE)이 안 되므로 「이 앞부분으로 시작하는 범위」로 찾는다. 아니면 null.
 */
function orderIdRange(q: string): { lo: string; hi: string } | null {
  const hex = q.replace(/^#/, '').replace(/-/g, '').toLowerCase()
  if (!/^[0-9a-f]{4,32}$/.test(hex)) return null
  const fmt = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  return { lo: fmt(hex.padEnd(32, '0')), hi: fmt(hex.padEnd(32, 'f')) }
}

/**
 * @함수명: settle
 * @설명: 묶음 하나를 실행하고, 실패하면 「불러오지 못함」 묶음으로 바꿉니다(다른 묶음을 막지 않는다).
 */
async function settle(key: string, title: string, run: () => Promise<SearchItem[]>): Promise<SearchGroup> {
  try {
    return { key, title, items: (await run()).slice(0, LIMIT) }
  } catch (err) {
    console.error(`[admin-search] ${key} 실패:`, err instanceof Error ? err.message : String(err))
    return { key, title, items: [], failed: true }
  }
}

/**
 * @함수명: adminGlobalSearch
 * @설명: 관리자 전체 검색. 두 글자 미만이면 빈 결과. 결과가 없는 묶음은 빼고 돌려줍니다.
 * @매개변수: rawQ - 입력한 검색어
 */
export async function adminGlobalSearch(rawQ: string): Promise<SearchResult> {
  try {
    await requireAdminOrThrow()
  } catch {
    return { ok: false, reason: '관리자 권한을 확인하지 못했습니다. 다시 로그인해 주세요.' }
  }
  const q = String(rawQ ?? '').trim().slice(0, 80)
  if (q.length < 2) return { ok: true, groups: [] }
  const like = toLike(q)
  // 구분 기호만 넣은 검색어는 LIKE가 「전부」가 되므로 찾지 않는다
  if (like.length < 2) return { ok: true, groups: [] }
  const admin = createAdminClient()
  const gw = gwClient()

  // 회원을 먼저 찾는다 — 그 회원의 주문·구매 기록·문의도 함께 보여 주려고
  let memberIds: string[] = []
  const members = await settle('users', '회원', async () => {
    const { users } = await fetchUserList({ q, sort: 'joined', page: 1, pageSize: LIMIT })
    memberIds = users.map((u) => u.id)
    return users.map((u) => ({
      href: `/admin/users/${u.id}`,
      title: [u.name, u.email].filter((v) => v && v !== '—').join(' · ') || '이름 없음',
      meta: `${u.status === 'inactive' ? '탈퇴 · ' : ''}가입 ${ymd(u.created_at)}`,
    }))
  })
  const byMember = memberIds.length > 0 ? `user_id.in.(${memberIds.join(',')})` : ''

  const [orders, licenses, keys, orgs, tickets] = await Promise.all([
    settle('orders', '주문', async () => {
      const ORDER_SELECT = 'id, amount, currency, status, created_at, product_prices(option_axis1_label, option_axis2_label, products(name))'
      const range = orderIdRange(q)
      const conds = [byMember, like.length >= 3 ? `depositor_email.ilike.%${like}%` : ''].filter(Boolean)
      const runs = []
      if (range) runs.push(admin.from('orders').select(ORDER_SELECT).gte('id', range.lo).lte('id', range.hi).order('created_at', { ascending: false }).limit(LIMIT))
      if (conds.length) runs.push(admin.from('orders').select(ORDER_SELECT).or(conds.join(',')).order('created_at', { ascending: false }).limit(LIMIT))
      const results = await Promise.all(runs)
      const seen = new Map<string, Record<string, unknown>>()
      for (const r of results) {
        if (r.error) throw new Error(r.error.message)
        for (const o of (r.data ?? []) as Record<string, unknown>[]) seen.set(o.id as string, o)
      }
      return [...seen.values()]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((o) => {
          const pp = one<{ option_axis1_label?: string | null; option_axis2_label?: string | null; products?: unknown }>(o.product_prices)
          const name = [one<{ name?: string }>(pp?.products)?.name, pp?.option_axis1_label, pp?.option_axis2_label].filter(Boolean).join(' ')
          return {
            href: `/admin/orders/${o.id as string}`,
            title: `#${(o.id as string).slice(0, 8).toUpperCase()}${name ? ` · ${name}` : ''}`,
            meta: `${formatMoney(o.amount as number, o.currency as string | null)} · ${ORDER_STATUS[o.status as string] ?? (o.status as string)}`,
          }
        })
    }),
    settle('licenses', '구매 기록', async () => {
      const conds = [byMember, like.length >= 4 ? `serial_key.ilike.%${like}%` : ''].filter(Boolean)
      if (!conds.length) return []
      const { data, error } = await admin.from('licenses').select('id, user_id, serial_key, status, expires_at, products(name)')
        .or(conds.join(',')).order('created_at', { ascending: false }).limit(LIMIT)
      if (error) throw new Error(error.message)
      return ((data ?? []) as Record<string, unknown>[]).map((l) => ({
        // 구매 기록은 따로 상세 화면이 없다 — 회원 상세의 「보유 라이선스」로 보낸다
        href: l.user_id ? `/admin/users/${l.user_id as string}` : '/admin/licenses',
        title: `${head8(l.serial_key as string)}${one<{ name?: string }>(l.products)?.name ? ` · ${one<{ name?: string }>(l.products)?.name}` : ''}`,
        meta: `${LICENSE_STATUS[l.status as string] ?? (l.status as string)}${l.expires_at ? ` · 만료 ${ymd(l.expires_at as string)}` : ''}`,
      }))
    }),
    settle('keys', '지니워크 키', async () => {
      if (!gw) throw new Error('앱 DB 접속 정보 없음')
      const { data, error } = await gw.from('license_keys')
        .select('id, license_key, buyer_email, tier, is_active, expires_at, hwid_mapping(count), gw_org_licenses(org_name)')
        .or(`license_key.ilike.%${like}%,buyer_email.ilike.%${like}%`).order('id', { ascending: false }).limit(LIMIT)
      if (error) throw new Error(error.message)
      const now = new Date()
      return ((data ?? []) as Record<string, unknown>[]).map((k) => {
        const org = one<{ org_name: string }>(k.gw_org_licenses)
        const pcs = (k.hwid_mapping as { count: number }[] | null)?.[0]?.count ?? 0
        const limit = tierPcCount(k.tier as string | null)
        return {
          // 기관 키는 기관 화면으로(키 목록 검색과 같은 규칙)
          href: `${org ? '/admin/gw-orgs' : '/admin/gw-keys'}/${k.id as number}`,
          title: `${head8(k.license_key as string)} · ${org?.org_name ?? (k.buyer_email as string | null) ?? '메일 없음'}`,
          meta: `${KEY_STATE_VIEW[keyState(k.is_active as boolean, k.expires_at as string | null, now)].label} · PC ${limit !== null ? `${pcs}/${limit}` : pcs}대`,
        }
      })
    }),
    settle('orgs', '기관', async () => {
      if (!gw) throw new Error('앱 DB 접속 정보 없음')
      const { data, error } = await gw.from('gw_org_licenses')
        .select('org_name, status, pc_count, contract_end, license_keys(id)')
        .or(`org_name.ilike.%${like}%,license_key.ilike.%${like}%,contact_email.ilike.%${like}%,contact_name.ilike.%${like}%,biz_reg_no.ilike.%${like}%`)
        .order('issued_at', { ascending: false }).limit(LIMIT)
      if (error) throw new Error(error.message)
      return ((data ?? []) as Record<string, unknown>[]).map((o) => {
        const k = one<{ id: number }>(o.license_keys)
        return {
          href: k ? `/admin/gw-orgs/${k.id}` : '/admin/gw-orgs',
          title: o.org_name as string,
          meta: `${ORG_STATUS_VIEW[o.status as string]?.label ?? (o.status as string)} · ${o.pc_count as number}대${o.contract_end ? ` · ~${(o.contract_end as string).replace(/-/g, '. ')}` : ''}`,
        }
      })
    }),
    settle('tickets', '회원 문의', async () => {
      const conds = [byMember, `subject.ilike.%${like}%`].filter(Boolean)
      const { data, error } = await admin.from('support_tickets').select('id, subject, status, created_at')
        .or(conds.join(',')).order('created_at', { ascending: false }).limit(LIMIT)
      if (error) throw new Error(error.message)
      return ((data ?? []) as Record<string, unknown>[]).map((t) => ({
        href: `/admin/support/${t.id as string}`,
        title: t.subject as string,
        meta: `${TICKET_STATUS[t.status as string] ?? (t.status as string)} · ${ymd(t.created_at as string)}`,
      }))
    }),
  ])

  const groups = [members, orders, licenses, keys, orgs, tickets].filter((g) => g.failed || g.items.length > 0)
  return { ok: true, groups }
}
