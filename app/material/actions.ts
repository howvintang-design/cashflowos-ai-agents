'use server'

// 🔒 Materials in / out of the store. Needs EDIT on the Material tab; re-checked here on
// every save. Rules (what counts as enough stock) live in lib/materials.ts.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/auth'
import { can, companiesOf } from '@/lib/permissions'
import { getRecords } from '@/lib/records'
import { mytToday } from '@/lib/deals'
import { APP_SOURCE, REMOVED, STORE, checkMove, isAppMove, qtyText, stockNow, itemKey, type MoveLine } from '@/lib/materials'

export type MoveInput = { batch: string; dir: 'in' | 'out'; date: string; place: string; staff: string; remark: string; lines: MoveLine[] }
export type MoveResult = { ok: boolean; error?: string }

async function editor() {
  const u = await getCurrentUser()
  if (!u || u.must_change_password) return { error: 'Please log in again.' }
  if (!can(u, 'material', 'edit') || !(companiesOf(u) as string[]).includes('homicare')) return { error: 'You need Edit access to Material for this.' }
  return { u }
}
const text = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)

export async function saveMoveAction(input: MoveInput): Promise<MoveResult> {
  const { u, error: denied } = await editor()
  if (!u) return { ok: false, error: denied }

  const dir = input?.dir
  if (dir !== 'in' && dir !== 'out') return { ok: false, error: 'Choose move in or move out.' }
  const date = String(input.date ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return { ok: false, error: 'Pick the date.' }
  if (date > mytToday()) return { ok: false, error: 'The date is in the future.' }
  const place = text(input.place, 100), staff = text(input.staff, 40), remark = text(input.remark, 300)
  if (!place) return { ok: false, error: dir === 'in' ? 'Where did it come from?' : 'Where is it going?' }
  if (!staff) return { ok: false, error: 'Who moved it?' }
  const batch = String(input.batch ?? '')
  if (!/^[\w-]{8,64}$/.test(batch)) return { ok: false, error: 'Please close the form and open it again.' }

  // Same form sent twice (slow phone line) = already saved, don't count it again.
  const dup = await supabase.from('records').select('id').eq('meta->>batch', batch).limit(1)
  if (dup.error) return { ok: false, error: 'Could not save. Try again.' }
  if (dup.data?.length) return { ok: true }

  const raw = (Array.isArray(input.lines) ? input.lines : []).map(l => ({
    item: String(l?.item ?? ''), full: Number(l?.full || 0), half: Number(l?.half || 0), partial: Number(l?.partial || 0),
  }))
  const checked = checkMove(await getRecords(), dir, raw)
  if ('error' in checked) return { ok: false, error: checked.error }

  const { error } = await supabase.from('records').insert(checked.lines.map(l => ({
    category: 'material_move', title: l.item, status: dir, amount: 0, due_date: date, notes: remark || null, company: 'homicare',
    meta: {
      source: APP_SOURCE, batch, action: dir === 'in' ? 'STORE IN' : 'STORE OUT',
      from: dir === 'in' ? place : STORE, to: dir === 'in' ? STORE : place,
      full: l.full, half: l.half, partial: l.partial, qty: qtyText(l), staff, created_by: u.username,
    },
  })))
  if (error) return { ok: false, error: 'Could not save: ' + error.message }
  revalidatePath('/', 'layout')
  return { ok: true }
}

// Take back a move entered by mistake. The row is kept (marked removed), just not counted.
export async function removeMoveAction(id: number): Promise<MoveResult> {
  const { u, error: denied } = await editor()
  if (!u) return { ok: false, error: denied }
  const rows = await getRecords()
  const row = rows.find(r => r.id === Number(id))
  if (!row || !isAppMove(row)) return { ok: false, error: 'Only moves entered in the app can be removed here.' }
  const after = stockNow(rows.filter(r => r.id !== row.id)).find(s => s.location === STORE && itemKey(s.name) === itemKey(row.title))
  if (after && (after.full < 0 || after.half < 0 || after.partial < 0)) {
    return { ok: false, error: 'Some of these cans have already been moved out. Remove that move first.' }
  }
  const { error } = await supabase.from('records')
    .update({ category: REMOVED, meta: { ...row.meta, removed_by: u.username, removed_at: new Date().toISOString() } })
    .eq('id', row.id).eq('category', 'material_move')
  if (error) return { ok: false, error: 'Could not remove it. Try again.' }
  revalidatePath('/', 'layout')
  return { ok: true }
}
